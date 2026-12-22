import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchRemoteText,
  normalizeExternalUrl,
  parseUniversalCatalog,
  parseUniversalDetail,
  parseUniversalPages,
} from './smartScraper.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

const app = express();
const PORT = Number(process.env.PORT || process.env.KOMA_API_PORT || 8080);

app.use(cors());
app.use(express.json());

/**
 * Validate external URLs to prevent local/private network SSRF.
 */
function parseSafeHttpUrl(rawUrl) {
  const normalized = normalizeExternalUrl(rawUrl);
  if (!normalized) return null;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '169.254.169.254'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'koma-mirror-server',
    timestamp: new Date().toISOString(),
  });
});

app.get('/api/proxy/json', async (req, res) => {
  const url = parseSafeHttpUrl(req.query.url);
  if (!url) {
    return res.status(400).json({ error: 'URL sumber tidak valid atau tidak diizinkan.' });
  }

  try {
    const result = await fetchRemoteText(url.toString());
    if (!result.ok) {
      return res.status(result.status).json({
        error: `Sumber mengembalikan status HTTP ${result.status}`,
      });
    }
    const data = JSON.parse(result.text);
    return res.json(data);
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal menghubungi sumber komik.',
    });
  }
});

app.get('/api/source/catalog', async (req, res) => {
  const url = parseSafeHttpUrl(req.query.url);
  if (!url) {
    return res.status(400).json({ error: 'URL sumber tidak valid.' });
  }
  const sourceId = typeof req.query.sourceId === 'string' ? req.query.sourceId : 'custom';
  const sourceName = typeof req.query.sourceName === 'string' ? req.query.sourceName : url.hostname;

  try {
    const result = await fetchRemoteText(url.toString());
    if (!result.ok) {
      return res.status(result.status).json({
        error: `Situs "${sourceName}" mengembalikan HTTP ${result.status}`,
      });
    }

    const comics = parseUniversalCatalog({
      text: result.text,
      contentType: result.contentType,
      url: result.finalUrl,
      sourceId,
      sourceName,
    });

    return res.json({ comics });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal mengambil katalog dari sumber.',
    });
  }
});

app.get('/api/source/detail', async (req, res) => {
  const url = parseSafeHttpUrl(req.query.url);
  if (!url) {
    return res.status(400).json({ error: 'URL detail komik tidak valid.' });
  }

  try {
    const result = await fetchRemoteText(url.toString(), url.origin);
    if (!result.ok) {
      return res.status(result.status).json({ error: `HTTP ${result.status}` });
    }
    const detail = parseUniversalDetail({ text: result.text, url: result.finalUrl });
    return res.json(detail);
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal memuat detail bab.',
    });
  }
});

app.get('/api/source/pages', async (req, res) => {
  const url = parseSafeHttpUrl(req.query.url);
  if (!url) {
    return res.status(400).json({ error: 'URL bab komik tidak valid.' });
  }

  try {
    const result = await fetchRemoteText(url.toString(), url.origin);
    if (!result.ok) {
      return res.status(result.status).json({ error: `HTTP ${result.status}` });
    }
    const pages = parseUniversalPages({ text: result.text, url: result.finalUrl });
    return res.json({ pages });
  } catch (err) {
    return res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal memuat halaman komik.',
    });
  }
});

app.get('/api/proxy/image', async (req, res) => {
  const url = parseSafeHttpUrl(req.query.url);
  if (!url) {
    return res.status(400).send('Invalid image URL');
  }

  const referer = typeof req.query.referer === 'string' ? req.query.referer : url.origin;

  const fetchImg = async (refHeader) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      return await fetch(url.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
          ...(refHeader ? { Referer: refHeader } : {}),
        },
      });
    } finally {
      clearTimeout(timeout);
    }
  };

  try {
    let response = await fetchImg(referer);
    if (response.status === 403 || response.status === 401) {
      response = await fetchImg(url.origin);
    }
    if (response.status === 403 || response.status === 401) {
      response = await fetchImg('');
    }

    if (!response.ok) {
      return res.status(response.status).send('Image fetch failed');
    }

    const contentType = response.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      return res.status(415).send('Response is not an image');
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    const arrayBuffer = await response.arrayBuffer();
    return res.send(Buffer.from(arrayBuffer));
  } catch {
    return res.status(502).send('Failed to proxy image');
  }
});

// Serve built Vite SPA in production (Cloud Run)
app.use(express.static(DIST_DIR, { maxAge: '1h' }));
app.use((req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  return res.sendFile(path.join(DIST_DIR, 'index.html'));
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Koma Mirror Server] Aktif di http://0.0.0.0:${PORT}`);
});
