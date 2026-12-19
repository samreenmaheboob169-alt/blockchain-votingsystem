import esbuild from 'esbuild';
import fs from 'node:fs';

fs.mkdirSync('api', { recursive: true });

await esbuild.build({
  stdin: {
    contents: "import { createExpressApp } from './server/app.ts';\nconst app = createExpressApp();\nexport default app;\n",
    resolveDir: process.cwd(),
    loader: 'ts'
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  packages: 'external',
  outfile: 'api/index.mjs',
  sourcemap: false,
  logLevel: 'info'
});
