import { VotingReceiptRecord } from '../types';

export function buildReceiptVerificationUrl(receiptCode: string): string {
  if (typeof window === 'undefined') return `/?verifyReceipt=${encodeURIComponent(receiptCode)}`;
  return `${window.location.origin}/?verifyReceipt=${encodeURIComponent(receiptCode)}`;
}

export async function generateReceiptQrDataUrl(receiptCode: string): Promise<string> {
  const { default: QRCode } = await import('qrcode');
  const url = buildReceiptVerificationUrl(receiptCode);
  return QRCode.toDataURL(url, {
    width: 240,
    margin: 1,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    }
  });
}

/**
 * Generates and downloads a privacy-preserving official-style PDF Voting Receipt.
 * Dynamically imports jsPDF so the heavy PDF engine never blocks initial page load.
 */
export async function downloadVotingReceiptPdf(receipt: VotingReceiptRecord): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const verifyUrl = buildReceiptVerificationUrl(receipt.receiptCode);
  const qrDataUrl = await generateReceiptQrDataUrl(receipt.receiptCode);

  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 108, 'F');

  doc.setFillColor(217, 119, 6);
  doc.rect(0, 108, pageWidth, 5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text('ELECTRACHAIN', 42, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text('CRYPTOGRAPHIC BALLOT INCLUSION RECEIPT', 42, 68);
  doc.text(
    receipt.isDemo
      ? 'MODE: ACADEMIC DEMO / LOCAL TESTNET LEDGER (NOT AN OFFICIAL GOVERNMENT ELECTION)'
      : 'VERIFIED ELECTION PROTOCOL — PRIVACY-PRESERVING PROOF OF INCLUSION',
    42,
    86
  );

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(42, 134, pageWidth - 84, 72, 8, 8, 'FD');

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('UNIQUE RECEIPT REFERENCE NUMBER', 58, 156);

  doc.setTextColor(180, 83, 9);
  doc.setFont('courier', 'bold');
  doc.setFontSize(20);
  doc.text(receipt.receiptCode, 58, 185);

  doc.setTextColor(5, 150, 105);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`STATUS: ${receipt.status.toUpperCase()}`, pageWidth - 170, 176);

  let y = 236;
  const rows: Array<[string, string]> = [
    ['Election Name', receipt.electionTitle],
    ['Election Identifier', receipt.electionId],
    ['Constituency / Jurisdiction', receipt.constituency],
    ['Accepted Timestamp (UTC)', new Date(receipt.issuedAt).toISOString()],
    ['Blockchain Block Number', `#${receipt.blockNumber}`],
    ['Ledger Transaction Hash', receipt.txHash],
    ['Cryptographic Receipt Hash', receipt.receiptHash]
  ];

  doc.setFontSize(10);
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(71, 85, 105);
    doc.text(label, 42, y);

    doc.setFont(label.includes('Hash') || label.includes('Identifier') ? 'courier' : 'helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(value, pageWidth - 230);
    doc.text(wrapped, 200, y);
    y += Math.max(22, wrapped.length * 14 + 8);

    doc.setDrawColor(226, 232, 240);
    doc.line(42, y - 10, pageWidth - 42, y - 10);
  }

  y += 12;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(42, y, pageWidth - 84, 150, 8, 8, 'FD');

  doc.addImage(qrDataUrl, 'PNG', 58, y + 14, 122, 122);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('QR Authenticity Verification', 200, y + 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const qrNote = doc.splitTextToSize(
    'Scan this QR code or visit the ElectraChain Receipt Verifier to confirm that your anonymous ballot transaction is sealed in the immutable Merkle tree.',
    pageWidth - 260
  );
  doc.text(qrNote, 200, y + 54);

  doc.setFont('courier', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(29, 78, 216);
  const urlLines = doc.splitTextToSize(verifyUrl, pageWidth - 260);
  doc.text(urlLines, 200, y + 106);

  y += 174;
  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(191, 219, 254);
  doc.roundedRect(42, y, pageWidth - 84, 68, 6, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 58, 138);
  doc.text('BALLOT SECRECY & PRIVACY GUARANTEE', 56, y + 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(30, 64, 175);
  const privacyCopy = doc.splitTextToSize(
    'This receipt is cryptographic proof that an eligible ballot was accepted—NOT proof of which candidate was selected. To protect voter secrecy and prevent coercion, no candidate choice, Voter ID/EPIC number, biometric data, mobile number, email address, or OTP is stored in this receipt or on the public ledger.',
    pageWidth - 112
  );
  doc.text(privacyCopy, 56, y + 36);

  doc.save(`ElectraChain-Receipt-${receipt.receiptCode}.pdf`);
}
