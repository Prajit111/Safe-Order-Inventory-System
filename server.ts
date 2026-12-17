import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const JAVA_ROOT = path.resolve(__dirname, 'java-backend');

interface ProjectFileEntry {
  path: string;
  language: string;
  content: string;
}

function detectLanguage(filePath: string): string {
  if (filePath.endsWith('.java')) return 'java';
  if (filePath.endsWith('.sql')) return 'sql';
  if (filePath.endsWith('.xml')) return 'xml';
  if (filePath.endsWith('.yml') || filePath.endsWith('.yaml')) return 'yaml';
  if (filePath.endsWith('.md')) return 'markdown';
  if (filePath.endsWith('Dockerfile')) return 'dockerfile';
  return 'text';
}

async function collectJavaFiles(dir: string, prefix = ''): Promise<ProjectFileEntry[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results: ProjectFileEntry[] = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectJavaFiles(full, rel)));
    } else if (entry.isFile()) {
      const content = await fs.readFile(full, 'utf-8');
      results.push({
        path: rel,
        language: detectLanguage(rel),
        content,
      });
    }
  }
  return results.sort((a, b) => a.path.localeCompare(b.path));
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/java-project/files', async (_req, res) => {
    try {
      const files = await collectJavaFiles(JAVA_ROOT);
      res.json({ files });
    } catch (error) {
      console.error('Failed to read Java project files:', error);
      res.status(500).json({ error: 'Unable to load Java project source tree.' });
    }
  });

  app.get('/api/java-project/download', async (_req, res) => {
    try {
      const files = await collectJavaFiles(JAVA_ROOT);
      const zip = new JSZip();
      for (const file of files) {
        zip.file(`ledgerlock-java-sql/${file.path}`, file.content);
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="ledgerlock-java-sql.zip"');
      res.send(buffer);
    } catch (error) {
      console.error('Failed to generate Java project archive:', error);
      res.status(500).json({ error: 'Unable to package Java project archive.' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
