import * as cheerio from 'cheerio';

const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

export function normalizeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let trimmed = rawUrl.trim();
  // Auto-convert GitHub file viewer URLs to raw.githubusercontent.com
  const ghBlob = trimmed.match(
    /^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i
  );
  if (ghBlob) {
    trimmed = `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
  }
  return trimmed;
}

export function resolveAbsoluteUrl(href, baseUrl) {
  if (!href) return '';
  const clean = href.trim();
  if (!clean || clean.startsWith('data:') || clean.startsWith('javascript:')) return '';
  try {
    return new URL(clean, baseUrl).toString();
  } catch {
    return '';
  }
}

export function proxyImageUrl(imgUrl, referer) {
  if (!imgUrl) return '';
  if (imgUrl.startsWith('/') || imgUrl.startsWith('data:')) return imgUrl;
  const params = new URLSearchParams({ url: imgUrl });
  if (referer) params.set('referer', referer);
  return `/api/proxy/image?${params.toString()}`;
}

export async function fetchRemoteText(url, referer) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        'User-Agent': BROWSER_UA,
        Accept: 'application/json, application/xml, text/xml, text/html;q=0.9, */*;q=0.8',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
        ...(referer ? { Referer: referer } : {}),
      },
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const text = await res.text();
    return { ok: res.ok, status: res.status, contentType, text, finalUrl: res.url || url };
  } finally {
    clearTimeout(timeout);
  }
}

function pickImageAttr($img) {
  const attrs = ['data-src', 'data-lazy-src', 'data-original', 'data-cfsrc', 'src'];
  for (const attr of attrs) {
    const val = $img.attr(attr);
    if (val && !val.startsWith('data:image/svg') && !val.startsWith('data:image/gif')) {
      return val.trim();
    }
  }
  return '';
}

function extractChapterNumber(text, fallback) {
  const match = text.match(/(?:ch(?:apter)?|bab|ep(?:isode)?)\s*[.:#-]?\s*(\d+(?:\.\d+)?)/i)
    || text.match(/\b(\d+(?:\.\d+)?)\b/);
  return match ? Number(match[1]) : fallback;
}

/**
 * Parse a catalog from JSON, RSS/Atom/OPDS XML, or HTML comic website.
 */
export function parseUniversalCatalog({ text, contentType, url, sourceId, sourceName }) {
  const trimmed = text.trim();

  // 1. JSON Catalog
  if (contentType.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const payload = JSON.parse(trimmed);
      const rawList = Array.isArray(payload) ? payload : payload.comics || payload.data || [];
      if (Array.isArray(rawList)) {
        return rawList
          .filter((item) => item && typeof item === 'object' && (item.title || item.name))
          .map((item, idx) => {
            const chapters = Array.isArray(item.chapters)
              ? item.chapters.map((ch, cIdx) => {
                  const pages = Array.isArray(ch.pages)
                    ? ch.pages.map((p) => proxyImageUrl(resolveAbsoluteUrl(p, url), url))
                    : undefined;
                  return {
                    id: ch.id || `${item.id || idx}-ch-${ch.number ?? cIdx + 1}`,
                    number: typeof ch.number === 'number' ? ch.number : cIdx + 1,
                    title: ch.title || `Bab ${ch.number ?? cIdx + 1}`,
                    publishedAt: ch.publishedAt || 'Baru',
                    pageCount: pages ? pages.length : ch.pageCount || 0,
                    pages,
                    url: ch.url ? resolveAbsoluteUrl(ch.url, url) : undefined,
                  };
                })
              : [];

            return {
              id: String(item.id || `json-${idx + 1}`),
              sourceId,
              sourceName,
              title: String(item.title || item.name),
              author: String(item.author || sourceName),
              cover: item.cover
                ? proxyImageUrl(resolveAbsoluteUrl(item.cover, url), url)
                : '/assets/covers/senja-kyoto.jpg',
              status: item.status === 'completed' ? 'completed' : 'ongoing',
              genres:
                Array.isArray(item.genres) && item.genres.length > 0
                  ? item.genres.map(String)
                  : ['Komik'],
              synopsis: String(item.synopsis || item.description || 'Ketuk untuk melihat detail dan daftar bab.'),
              updatedAt: String(item.updatedAt || 'Baru'),
              latestChapterNumber:
                typeof item.latestChapterNumber === 'number'
                  ? item.latestChapterNumber
                  : chapters.reduce((m, c) => Math.max(m, c.number), 1),
              chapters,
              url: item.url ? resolveAbsoluteUrl(item.url, url) : undefined,
              detailLoaded: chapters.length > 0,
            };
          });
      }
    } catch {
      // Fall through to XML / HTML parsing
    }
  }

  // 2. RSS / Atom / OPDS XML Feed
  if (
    contentType.includes('xml') ||
    trimmed.startsWith('<?xml') ||
    trimmed.startsWith('<rss') ||
    trimmed.startsWith('<feed')
  ) {
    const $ = cheerio.load(trimmed, { xmlMode: true });
    const entries = $('entry, item').toArray().slice(0, 40);
    const items = [];
    entries.forEach((el, idx) => {
      const $el = $(el);
      const title = $el.find('title').first().text().trim();
      if (!title) return;
      const link =
        $el.find('link[rel="alternate"]').attr('href') ||
        $el.find('link[type*="html"]').attr('href') ||
        $el.find('link').first().attr('href') ||
        $el.find('link').first().text().trim();
      const thumb =
        $el.find('link[rel*="image"], link[rel*="thumbnail"]').attr('href') ||
        $el.find('media\\:thumbnail, media\\:content, enclosure[type^="image"]').attr('url') ||
        '';
      const summary = $el.find('summary, description').first().text().replace(/<[^>]+>/g, '').trim();
      const absLink = resolveAbsoluteUrl(link, url);
      const absCover = resolveAbsoluteUrl(thumb, url);
      items.push({
        id: `feed-${idx + 1}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
        sourceId,
        sourceName,
        title,
        author: $el.find('author name, dc\\:creator').first().text().trim() || sourceName,
        cover: absCover ? proxyImageUrl(absCover, url) : '/assets/covers/menara-kabut.jpg',
        status: 'ongoing',
        genres: ['Feed'],
        synopsis: summary || 'Dari feed sumber komik.',
        updatedAt: $el.find('updated, pubDate').first().text().trim().slice(0, 16) || 'Baru',
        latestChapterNumber: extractChapterNumber(title, 1),
        chapters: [],
        url: absLink || undefined,
        detailLoaded: false,
      });
    });
    if (items.length > 0) return items;
  }

  // 3. HTML Comic Website Smart Parser (Madara / MangaStream / WP-Manga / Komikcast / Generic)
  const $ = cheerio.load(text);
  const candidates = [];
  const seenHref = new Set();

  const cardSelectors = [
    '.bs .bsx',
    '.utao .uta',
    '.page-item-detail',
    '.list-update_item',
    '.manga-item',
    '.comic-item',
    'article',
    '.series-card',
    '.bge',
  ];

  const collectFromNodes = (nodes) => {
    nodes.forEach((node) => {
      if (candidates.length >= 36) return;
      const $node = $(node);
      const $link = $node.find('a[href]').first();
      const href = resolveAbsoluteUrl($link.attr('href'), url);
      if (!href || seenHref.has(href)) return;

      const $img = $node.find('img').first();
      const rawImg = pickImageAttr($img);
      const coverAbs = resolveAbsoluteUrl(rawImg, url);
      if (!coverAbs) return;

      const title =
        $node.find('.tt, .title, h2, h3, h4, .post-title').first().text().trim() ||
        $link.attr('title')?.trim() ||
        $img.attr('alt')?.trim() ||
        '';
      if (!title || title.length < 2) return;

      const chapText =
        $node.find('.epxs, .chapter, .ch, .latest-chap, .ep').first().text().trim() || '';
      const latestNum = extractChapterNumber(chapText, 1);

      seenHref.add(href);
      candidates.push({
        id: `web-${candidates.length + 1}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
        sourceId,
        sourceName,
        title,
        author: sourceName,
        cover: proxyImageUrl(coverAbs, url),
        status: /tamat|completed|end/i.test($node.text()) ? 'completed' : 'ongoing',
        genres: ['Web Komik'],
        synopsis: 'Ketuk komik ini untuk memuat sinopsis dan daftar bab langsung dari sumber.',
        updatedAt: chapText || 'Terbaru',
        latestChapterNumber: latestNum,
        chapters: [],
        url: href,
        detailLoaded: false,
      });
    });
  };

  for (const selector of cardSelectors) {
    const matched = $(selector).toArray();
    if (matched.length >= 3) {
      collectFromNodes(matched);
      if (candidates.length >= 6) break;
    }
  }

  // Fallback generic scan: any link wrapping an image with meaningful title/alt
  if (candidates.length < 4) {
    $('a[href]').each((_i, el) => {
      if (candidates.length >= 30) return;
      const $a = $(el);
      const $img = $a.find('img').first();
      if ($img.length === 0) return;
      const href = resolveAbsoluteUrl($a.attr('href'), url);
      if (!href || seenHref.has(href) || /login|register|privacy|contact|discord|facebook|twitter/i.test(href)) {
        return;
      }
      const rawImg = pickImageAttr($img);
      const coverAbs = resolveAbsoluteUrl(rawImg, url);
      if (!coverAbs || /logo|icon|avatar|banner|ads/i.test(coverAbs)) return;
      const title = ($a.attr('title') || $img.attr('alt') || $a.text()).replace(/\s+/g, ' ').trim();
      if (!title || title.length < 3 || title.length > 110) return;

      seenHref.add(href);
      candidates.push({
        id: `web-${candidates.length + 1}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
        sourceId,
        sourceName,
        title,
        author: sourceName,
        cover: proxyImageUrl(coverAbs, url),
        status: 'ongoing',
        genres: ['Web Komik'],
        synopsis: 'Ketuk untuk memuat daftar bab langsung dari situs sumber.',
        updatedAt: 'Terbaru',
        latestChapterNumber: 1,
        chapters: [],
        url: href,
        detailLoaded: false,
      });
    });
  }

  return candidates;
}

/**
 * Parse comic detail page (synopsis, genres, status, chapter links).
 */
export function parseUniversalDetail({ text, url }) {
  const $ = cheerio.load(text);

  const synopsis =
    $('.entry-content[itemprop="description"], .summary__content, .desc, .sinopsis, .description-summary')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim() || '';

  const genres = [];
  $('.mgen a, .genres-content a, .genre-info a, a[rel="tag"]').each((_i, el) => {
    const g = $(el).text().trim();
    if (g && g.length < 28 && !genres.includes(g)) genres.push(g);
  });

  const chapters = [];
  const seenCh = new Set();
  const chapterSelectors = [
    '#chapterlist li a[href]',
    '.wp-manga-chapter a[href]',
    '.eplister li a[href]',
    '.clstyle li a[href]',
    '.chapter-list a[href]',
    '.list-chapter a[href]',
  ];

  const extractLinks = (links) => {
    links.forEach((el, idx) => {
      const $a = $(el);
      const href = resolveAbsoluteUrl($a.attr('href'), url);
      if (!href || seenCh.has(href)) return;
      const rawTitle =
        $a.find('.chapternum, .chapter-title').first().text().trim() ||
        $a.text().replace(/\s+/g, ' ').trim();
      if (!rawTitle || rawTitle.length < 2) return;
      const dateText = $a.find('.chapterdate, .chapter-release-date').first().text().trim() || 'Tersedia';
      const num = extractChapterNumber(rawTitle, links.length - idx);
      seenCh.add(href);
      chapters.push({
        id: `ch-${chapters.length + 1}-${num}`,
        number: num,
        title: rawTitle,
        publishedAt: dateText,
        pageCount: 0,
        url: href,
      });
    });
  };

  for (const sel of chapterSelectors) {
    const found = $(sel).toArray();
    if (found.length > 0) {
      extractLinks(found);
      break;
    }
  }

  // Fallback chapter link detection by URL/text pattern
  if (chapters.length === 0) {
    const fallback = $('a[href]')
      .toArray()
      .filter((el) => {
        const href = $(el).attr('href') || '';
        const txt = $(el).text().trim();
        return /(?:chapter|bab|ch-|ep-)/i.test(href) || /^(?:chapter|bab|ch\.?)\s*\d+/i.test(txt);
      });
    extractLinks(fallback.slice(0, 120));
  }

  return {
    synopsis,
    genres: genres.slice(0, 6),
    chapters: chapters.slice(0, 200),
  };
}

/**
 * Extract comic panel image URLs from a chapter page.
 */
export function parseUniversalPages({ text, url }) {
  const $ = cheerio.load(text);
  const selectors = [
    '#readerarea img',
    '.reading-content img',
    '.chapter-content img',
    '.container-chapter-reader img',
    '.main-reading-area img',
    'article img',
  ];

  const pages = [];
  const seen = new Set();

  for (const sel of selectors) {
    const imgs = $(sel).toArray();
    if (imgs.length >= 2) {
      imgs.forEach((img) => {
        const raw = pickImageAttr($(img));
        const abs = resolveAbsoluteUrl(raw, url);
        if (!abs || seen.has(abs) || /logo|icon|avatar|emoji|banner|discord|donate|kofi|patreon/i.test(abs)) {
          return;
        }
        seen.add(abs);
        pages.push({
          index: pages.length,
          url: proxyImageUrl(abs, url),
          alt: `Halaman ${pages.length + 1}`,
        });
      });
      if (pages.length > 0) break;
    }
  }

  return pages;
}
