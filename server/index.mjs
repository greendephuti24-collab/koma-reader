import express from 'express';
import cors from 'cors';
import {
  fetchRemoteText,
  normalizeExternalUrl,
  parseUniversalCatalog,
  parseUniversalDetail,
  parseUniversalPages,
} from './smartScraper.mjs';

const app = express();
const PORT = process.env.KOMA_API_PORT || 3001;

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
    service: 'koma-source-proxy',
    adapters: ['local-demo', 'json-feed', 'universal-web-xml'],
    timestamp: new Date().toISOString(),
  });
});

/**
 * Proxy JSON feeds (auto-converts GitHub blob URLs to raw URLs).
 */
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

/**
 * Universal catalog endpoint: reads JSON, RSS/OPDS XML, or HTML comic website.
 */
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

/**
 * Universal comic detail endpoint: fetches synopsis, genres, and chapter list.
 */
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

/**
 * Universal chapter pages endpoint: extracts comic panel images with Referer proxy.
 */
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

/**
 * Proxy comic cover/page images with Referer header to prevent hotlink blocking.
 */
app.get('/api/proxy/image', async (req, res) => {
  const url = parseSafeHttpUrl(req.query.url);
  if (!url) {
    return res.status(400).send('Invalid image URL');
  }

  const referer = typeof req.query.referer === 'string' ? req.query.referer : url.origin;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const response = await fetch(url.toString(), {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
        Referer: referer,
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });
    clearTimeout(timeout);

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

app.listen(PORT, '127.0.0.1', () => {
  console.log(`[Koma Proxy] Aktif di http://127.0.0.1:${PORT}`);
});
