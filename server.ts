import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createExpressApp } from './server/app.ts';
import { startBackgroundWorker, stopBackgroundWorker } from './server/worker.ts';

export { createExpressApp };

async function startServer() {
  const app = createExpressApp();
  startBackgroundWorker();

  const PORT = Number(process.env.PORT || 3000);
  const isDev = process.env.NODE_ENV === 'development';
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndexPath = path.join(distDir, 'index.html');
  const useProdStatic =
    !isDev &&
    (process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE)) &&
    fs.existsSync(distIndexPath);

  if (!useProdStatic) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (!fs.existsSync(distIndexPath)) {
        res.status(503).send('Application bundle is building. Please refresh shortly.');
        return;
      }
      res.sendFile(distIndexPath);
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`ElectraChain full-stack server running on http://0.0.0.0:${PORT}`);
  });

  process.on('SIGTERM', () => {
    stopBackgroundWorker();
    server.close(() => process.exit(0));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startServer().catch(err => {
    console.error('Failed to start ElectraChain server:', err);
    process.exit(1);
  });
}
