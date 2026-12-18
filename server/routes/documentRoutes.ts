import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { db, PRIVATE_DOCS_DIR, purgeExpiredRetentionData } from '../db.ts';
import {
  checkRateLimit,
  compareOcrNames,
  resolveConfinedPath,
  sanitizeHeaderFilename,
  validateMagicBytes,
  validateVoterIdFormat
} from '../security.ts';
import { extractVoterIdLocalWithTesseract, extractVoterIdWithGemini, normalizeExtractedEpic } from '../ocr.ts';
import {
  addAuditLog,
  addSecurityAlert,
  formatVoterRow,
  getClientIp,
  normalizeConstituencyName,
  requireAuth,
  requireOfficerOrAdmin
} from './helpers.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Allowed formats: JPG, JPEG, PNG, WEBP, PDF.'));
    }
  }
});

export function registerDocumentRoutes(router: express.Router) {
  router.post('/documents/scan-id', (req, res) => {
    const rl = checkRateLimit(`scan-id:${getClientIp(req)}`, 30, 10 * 60 * 1000);
    if (!rl.allowed) {
      res.status(429).json({
        success: false,
        message: `Too many scan attempts. Please wait ${rl.retryAfterSec}s.`
      });
      return;
    }

    upload.single('document')(req, res, async (uploadErr) => {
      if (uploadErr) {
        const msg =
          uploadErr.code === 'LIMIT_FILE_SIZE'
            ? 'Maximum File Size Exceeded! Please upload an image smaller than or equal to 5 MB.'
            : uploadErr.message || 'File upload failed.';
        res.status(400).json({ success: false, message: msg });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: 'No document file uploaded.' });
        return;
      }

      if (!validateMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          success: false,
          message: 'Unsupported or corrupted file content. Please upload a valid JPG, PNG, WEBP, or PDF.'
        });
        return;
      }

      let ocrResult = await extractVoterIdWithGemini({
        buffer: file.buffer,
        mimeType: file.mimetype
      });

      if (!ocrResult.ok && !ocrResult.providerAvailable) {
        ocrResult = await extractVoterIdLocalWithTesseract({
          buffer: file.buffer,
          mimeType: file.mimetype
        });
      }

      if (!ocrResult.ok || !ocrResult.data) {
        res.json({
          success: false,
          providerAvailable: ocrResult.providerAvailable,
          message: ocrResult.errorMessage || 'Server vision scan unavailable; falling back to local scan.'
        });
        return;
      }

      if (ocrResult.data.isVoterIdCard === false) {
        res.status(400).json({
          success: false,
          notVoterId: true,
          unreadableImage: Boolean(ocrResult.unreadableImage),
          providerAvailable: ocrResult.providerAvailable,
          message: 'Invalid Document! Please upload a valid Indian Voter ID card.'
        });
        return;
      }

      res.json({
        success: true,
        providerAvailable: ocrResult.providerAvailable,
        ocrEngine: ocrResult.ocrEngine || 'gemini_vision',
        extracted: ocrResult.data
      });
    });
  });

  router.post('/documents/upload', requireAuth, (req, res) => {
    upload.single('document')(req, res, async (uploadErr) => {
      if (uploadErr) {
        const msg =
          uploadErr.code === 'LIMIT_FILE_SIZE'
            ? 'Maximum File Size Exceeded! Please upload an image smaller than or equal to 5 MB.'
            : uploadErr.message || 'File upload failed.';
        res.status(400).json({ success: false, message: msg });
        return;
      }

      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, message: 'No document file uploaded.' });
        return;
      }
      if (String(req.body?.isVoterIdCard || '') === 'false') {
        res.status(400).json({
          success: false,
          message: 'Invalid Document! Please upload a valid Indian Voter ID card.'
        });
        return;
      }

      if (!validateMagicBytes(file.buffer, file.mimetype)) {
        res.status(400).json({
          success: false,
          message: 'File signature check failed. Upload a genuine JPG, PNG, WEBP, or PDF document.'
        });
        return;
      }

      const voter = req.auth!.voter;
      const ext =
        file.mimetype === 'application/pdf'
          ? '.pdf'
          : file.mimetype === 'image/png'
            ? '.png'
            : file.mimetype === 'image/webp'
              ? '.webp'
              : '.jpg';
      const docId = `doc-${crypto.randomUUID()}`;
      const storageKey = `${docId}${ext}`;

      try {
        const confinedTarget = resolveConfinedPath(PRIVATE_DOCS_DIR, storageKey);
        fs.writeFileSync(confinedTarget, file.buffer);
      } catch {
        res.status(500).json({ success: false, message: 'Failed to store document in private encrypted storage.' });
        return;
      }

      let ocrStatus = String(req.body?.ocrStatus || 'not_run');
      let ocrExtractedText = String(req.body?.ocrExtractedText || '').slice(0, 4000);
      let ocrExtractedEpic = normalizeExtractedEpic(String(req.body?.ocrExtractedEpic || ''));
      let ocrExtractedName = String(req.body?.ocrExtractedName || '').trim();
      let ocrExtractedDob = String(req.body?.ocrExtractedDob || '').trim();
      let ocrExtractedGender = String(req.body?.ocrExtractedGender || '').trim();
      let ocrExtractedConstituency = String(req.body?.ocrExtractedConstituency || '').trim();

      if (!ocrExtractedEpic && ocrExtractedText) {
        ocrExtractedEpic = normalizeExtractedEpic(ocrExtractedText);
      }

      if (!ocrExtractedEpic && ocrStatus !== 'completed') {
        const serverScan = await extractVoterIdWithGemini({
          buffer: file.buffer,
          mimeType: file.mimetype
        });
        if (serverScan.ok && serverScan.data) {
          if (serverScan.data.isVoterIdCard === false) {
            try {
              const badPath = resolveConfinedPath(PRIVATE_DOCS_DIR, storageKey);
              if (fs.existsSync(badPath)) fs.unlinkSync(badPath);
            } catch {}
            res.status(400).json({
              success: false,
              message: 'Invalid Document! Please upload a valid Indian Voter ID card.'
            });
            return;
          }
          ocrStatus = 'completed';
          if (serverScan.data.epicNumber) ocrExtractedEpic = serverScan.data.epicNumber;
          if (serverScan.data.fullName && !ocrExtractedName) ocrExtractedName = serverScan.data.fullName;
          if (serverScan.data.dob && !ocrExtractedDob) ocrExtractedDob = serverScan.data.dob;
          if (serverScan.data.gender && !ocrExtractedGender) ocrExtractedGender = serverScan.data.gender;
          if (serverScan.data.constituency && !ocrExtractedConstituency) ocrExtractedConstituency = serverScan.data.constituency;
          if (serverScan.data.readableSummary && !ocrExtractedText) {
            ocrExtractedText = serverScan.data.readableSummary;
          }
        }
      }

      let idPhotoTemplateJson: string | null = null;
      if (req.body?.idPhotoDescriptor) {
        try {
          const parsedVec = JSON.parse(String(req.body.idPhotoDescriptor));
          if (Array.isArray(parsedVec) && parsedVec.length >= 16 && parsedVec.length <= 512) {
            idPhotoTemplateJson = JSON.stringify(parsedVec.map(v => Number(v) || 0));
          }
        } catch {
          // ignore
        }
      }

      const discrepancies: string[] = [];
      if (
        ocrExtractedEpic &&
        validateVoterIdFormat(ocrExtractedEpic).valid &&
        ocrExtractedEpic !== voter.epic_number.toUpperCase()
      ) {
        discrepancies.push(
          `Voter ID mismatch: Registration has "${voter.epic_number}" while OCR extracted "${ocrExtractedEpic}".`
        );
      }
      if (ocrExtractedName && !compareOcrNames(voter.full_name, ocrExtractedName)) {
        discrepancies.push(
          `Name mismatch: Registration has "${voter.full_name}" while OCR extracted "${ocrExtractedName}".`
        );
      }
      if (ocrExtractedDob && /^\d{4}-\d{2}-\d{2}$/.test(ocrExtractedDob) && ocrExtractedDob !== voter.dob) {
        discrepancies.push(
          `DOB mismatch: Registration has "${voter.dob}" while OCR extracted "${ocrExtractedDob}".`
        );
      }
      if (ocrExtractedConstituency) {
        const regNorm = normalizeConstituencyName(voter.constituency);
        const extNorm = normalizeConstituencyName(ocrExtractedConstituency);
        if (regNorm && extNorm && !regNorm.includes(extNorm) && !extNorm.includes(regNorm)) {
          discrepancies.push(
            `Constituency mismatch: Registration has "${voter.constituency}" while OCR extracted "${ocrExtractedConstituency}".`
          );
        }
      }

      const reviewStatus = discrepancies.length > 0 ? 'mismatch_flagged' : 'pending_review';
      const nowIso = new Date().toISOString();
      const retentionExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();

      db.prepare(`
        INSERT INTO identity_documents (
          id, voter_id, private_storage_key, file_name, mime_type, file_size, uploaded_at,
          ocr_status, ocr_extracted_text, ocr_extracted_epic, ocr_extracted_name,
          ocr_extracted_dob, ocr_extracted_gender, ocr_extracted_constituency,
          discrepancies_json, review_status, retention_expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        docId,
        voter.id,
        storageKey,
        path.basename(file.originalname || `voter_id${ext}`),
        file.mimetype,
        file.size,
        nowIso,
        ocrStatus,
        ocrExtractedText || null,
        ocrExtractedEpic || null,
        ocrExtractedName || null,
        ocrExtractedDob || null,
        ocrExtractedGender || null,
        ocrExtractedConstituency || null,
        JSON.stringify(discrepancies),
        reviewStatus,
        retentionExpiresAt
      );

      db.prepare(`
        UPDATE voters
        SET document_id = ?, document_status = ?, ocr_extracted_epic = ?, ocr_extracted_name = ?,
            ocr_discrepancies_json = ?,
            id_photo_template_json = COALESCE(?, id_photo_template_json)
        WHERE id = ?
      `).run(
        docId,
        reviewStatus,
        ocrExtractedEpic || null,
        ocrExtractedName || null,
        JSON.stringify(discrepancies),
        idPhotoTemplateJson,
        voter.id
      );

      if (reviewStatus === 'mismatch_flagged') {
        addSecurityAlert(
          'medium',
          'OCR_MISMATCH',
          `Voter ID document OCR discrepancy flagged for ${voter.epic_number}: ${discrepancies.join(' | ')}`,
          getClientIp(req)
        );
      }

      addAuditLog(
        'VOTER_ID_DOCUMENT_UPLOADED',
        voter.epic_number,
        `Private Voter ID document stored (key ${docId}, status: ${reviewStatus}). Document is kept strictly off-chain.`
      );

      const updatedVoter = db.prepare('SELECT * FROM voters WHERE id = ?').get(voter.id) as Record<string, any>;

      res.status(201).json({
        success: true,
        message:
          reviewStatus === 'mismatch_flagged'
            ? 'Document stored privately, but OCR detected details differing from your registration form. Flagged for correction or Verification Officer review.'
            : 'Voter ID card accepted and stored privately for Verification Officer review.',
        document: {
          id: docId,
          voterId: voter.id,
          fileName: path.basename(file.originalname || `voter_id${ext}`),
          mimeType: file.mimetype,
          fileSize: file.size,
          uploadedAt: nowIso,
          ocrStatus,
          ocrExtractedEpic: ocrExtractedEpic || undefined,
          ocrExtractedName: ocrExtractedName || undefined,
          ocrExtractedDob: ocrExtractedDob || undefined,
          ocrExtractedGender: ocrExtractedGender || undefined,
          ocrExtractedConstituency: ocrExtractedConstituency || undefined,
          discrepancies,
          reviewStatus,
          retentionExpiresAt
        },
        voter: formatVoterRow(updatedVoter)
      });
    });
  });

  router.get('/documents/:id/content', requireAuth, (req, res) => {
    const doc = db.prepare('SELECT * FROM identity_documents WHERE id = ?').get(req.params.id) as
      | Record<string, any>
      | undefined;

    if (!doc) {
      res.status(404).json({ success: false, message: 'Document not found.' });
      return;
    }

    const isOwner = doc.voter_id === req.auth!.voterId;
    const isOfficer = ['admin', 'verification_officer', 'system_admin'].includes(req.auth!.role);
    if (!isOwner && !isOfficer) {
      res.status(403).json({ success: false, message: 'Access denied to private identity document.' });
      return;
    }

    try {
      const confinedPath = resolveConfinedPath(PRIVATE_DOCS_DIR, doc.private_storage_key);
      if (!fs.existsSync(confinedPath)) {
        res.status(404).json({ success: false, message: 'Stored document file is unavailable.' });
        return;
      }
      res.setHeader('Content-Type', doc.mime_type);
      res.setHeader('Cache-Control', 'no-store, private');
      res.setHeader('Content-Disposition', `inline; filename="${sanitizeHeaderFilename(doc.file_name)}"`);
      fs.createReadStream(confinedPath).pipe(res);
    } catch {
      res.status(400).json({ success: false, message: 'Invalid document reference.' });
    }
  });

  router.post('/documents/purge-expired', requireOfficerOrAdmin, (_req, res) => {
    const result = purgeExpiredRetentionData();
    res.json({ success: true, ...result });
  });
}
