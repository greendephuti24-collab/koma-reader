import * as cheerio from 'cheerio';

const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';

// Non-comic paths that must never be mirrored into the comic catalog
const NON_COMIC_URL_RE =
  /(?:\/(?:genre|genres|tag|tags|author|artist|page|blog|news|berita|artikel|info|about|tentang|contact|kontak|dmca|privacy|tos|terms|login|register|account|bookmark|history|riwayat|jadwal|schedule|apk|download-app|donasi|donate|iklan|ads|promo|event|forum|community|store|shop|merch|topup|slot|judi|casino|togel|video|anime|novel|light-novel|ln|daftar-komik|list-komik|project-list|az-list)(?:\/|$|\?))/i;

const NON_COMIC_TITLE_RE =
  /(?:download\s+apk|join\s+(?:discord|telegram|grup)|donasi|saweria|trakteer|pasang\s+iklan|baca\s+novel|nonton\s+anime|pengumuman|maintenance|jadwal\s+rilis|daftar\s+isi|kebijakan\s+privasi|dmca|hubungi\s+kami|slot\s+gacor|judi\s+online|top\s*up|login|daftar\s+akun)/i;

// Icons, badges, flags, and ad images that must never be picked as comic covers
const COVER_NOISE_RE =
  /(?:logo|favicon|avatar|gravatar|emoji|smilies|flag|badge|ribbon|star|rating|crown|fire|hot\.|new\.|up\.|icon|banner|ads|iklan|promo|trakteer|saweria|ko-fi|kofi|patreon|discord|facebook|twitter|whatsapp|telegram|placeholder|spinner|loading|1x1|blank\.gif|\.svg(?:[?#].*)?$|\/types?\/(?:manga|manhwa|manhua)\.(?:png|webp|gif))/i;

const PANEL_NOISE_RE =
  /(?:logo|favicon|avatar|gravatar|emoji|smilies|ads|iklan|banner|promo|trakteer|saweria|ko-fi|kofi|patreon|discord|facebook|twitter|whatsapp|telegram|share|spinner|loading|placeholder|1x1|blank\.gif|slot|judi|casino|togel|\.svg(?:[?#].*)?$)/i;

const COMIC_SERIES_PATH_RE =
  /\/(?:manga|komik|manhwa|manhua|series|comic|webtoon|title)\/[^/?#]+/i;

export function normalizeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let trimmed = rawUrl.trim();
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
  if (!clean || clean.startsWith('data:') || clean.startsWith('javascript:') || clean.startsWith('#')) {
    return '';
  }
  try {
    return new URL(clean, baseUrl).toString();
  } catch {
    return '';
  }
}

function isSameSite(targetUrl, baseUrl) {
  try {
    const a = new URL(targetUrl).hostname.replace(/^www\./, '').toLowerCase();
    const b = new URL(baseUrl).hostname.replace(/^www\./, '').toLowerCase();
    return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
  } catch {
    return false;
  }
}

function isValidComicCandidate({ href, title, baseUrl, requireSeriesPath = false }) {
  if (!href || !title) return false;
  if (!isSameSite(href, baseUrl)) return false;
  if (NON_COMIC_URL_RE.test(href)) return false;
  if (NON_COMIC_TITLE_RE.test(title)) return false;
  if (title.length < 2 || title.length > 130) return false;
  // Reject bare homepage links
  try {
    const parsed = new URL(href);
    if (!parsed.pathname || parsed.pathname === '/') return false;
  } catch {
    return false;
  }
  if (requireSeriesPath && !COMIC_SERIES_PATH_RE.test(href)) return false;
  return true;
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

/**
 * Pick the highest-resolution candidate from an HTML srcset attribute.
 */
function pickLargestFromSrcset(srcset) {
  if (!srcset || typeof srcset !== 'string') return '';
  const parts = srcset
    .split(',')
    .map((entry) => entry.trim().split(/\s+/))
    .filter((pair) => pair[0] && !pair[0].startsWith('data:'));
  if (parts.length === 0) return '';

  let bestUrl = parts[0][0];
  let bestScore = 0;
  for (const [candidate, descriptor] of parts) {
    let score = 1;
    if (descriptor) {
      const w = descriptor.match(/^(\d+)w$/i);
      const x = descriptor.match(/^(\d+(?:\.\d+)?)x$/i);
      if (w) score = Number(w[1]);
      else if (x) score = Number(x[1]) * 400;
    }
    if (score >= bestScore) {
      bestScore = score;
      bestUrl = candidate;
    }
  }
  return bestUrl;
}

function pickImageAttr($img) {
  if (!$img || $img.length === 0) return '';

  // Prefer largest srcset if present
  const srcset = $img.attr('data-srcset') || $img.attr('srcset');
  const fromSrcset = pickLargestFromSrcset(srcset);
  if (fromSrcset && !fromSrcset.startsWith('data:image/svg') && !fromSrcset.startsWith('data:image/gif')) {
    return fromSrcset;
  }

  const attrs = ['data-src', 'data-lazy-src', 'data-original', 'data-cfsrc', 'data-litespeed-src', 'src'];
  for (const attr of attrs) {
    const val = $img.attr(attr);
    if (val && !val.startsWith('data:image/svg') && !val.startsWith('data:image/gif')) {
      return val.trim();
    }
  }
  return '';
}

function isTinyIconImg($img) {
  const w = Number($img.attr('width') || 0);
  const h = Number($img.attr('height') || 0);
  if ((w > 0 && w < 56) || (h > 0 && h < 56)) return true;
  const cls = ($img.attr('class') || '').toLowerCase();
  if (/\b(?:flag|icon|badge|emoji|avatar|logo)\b/.test(cls)) return true;
  return false;
}

/**
 * Accurately picks the real comic cover image inside a card, ignoring flags,
 * type icons, "HOT/NEW" badges, and tiny thumbnails.
 */
function pickBestCoverUrl($, $node, baseUrl) {
  const coverSelectors = [
    '.bgei img',
    '.ls4v img',
    '.ls2v img',
    '.limit img',
    '.imgu img',
    '.thumb img',
    '.item-thumb img',
    '.series-thumb img',
    'img.wp-post-image',
    'img.ts-post-image',
    'img',
  ];

  for (const sel of coverSelectors) {
    const imgs = $node.find(sel).toArray();
    for (const el of imgs) {
      const $img = $(el);
      if (isTinyIconImg($img)) continue;
      const raw = pickImageAttr($img);
      const abs = resolveAbsoluteUrl(raw, baseUrl);
      if (!abs || COVER_NOISE_RE.test(abs)) continue;
      return abs;
    }
  }

  // Fallback: check <noscript> inside the card
  const noscripts = $node.find('noscript').toArray();
  for (const ns of noscripts) {
    const inner = $(ns).html() || $(ns).text() || '';
    if (!inner.includes('<img')) continue;
    const $ns = cheerio.load(inner);
    const $img = $ns('img').first();
    if (isTinyIconImg($img)) continue;
    const abs = resolveAbsoluteUrl(pickImageAttr($img), baseUrl);
    if (abs && !COVER_NOISE_RE.test(abs)) return abs;
  }

  return '';
}

function extractChapterNumber(text, fallback) {
  const match =
    text.match(/(?:ch(?:apter)?|bab|ep(?:isode)?)\s*[.:#-]?\s*(\d+(?:\.\d+)?)/i) ||
    text.match(/\b(\d+(?:\.\d+)?)\b/);
  return match ? Number(match[1]) : fallback;
}

/**
 * Parse a comic-only catalog from JSON, RSS/Atom/OPDS XML, or HTML comic website.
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
                : './favicon.svg',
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
      if (!title || NON_COMIC_TITLE_RE.test(title)) return;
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
      if (absLink && NON_COMIC_URL_RE.test(absLink)) return;
      items.push({
        id: `feed-${idx + 1}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
        sourceId,
        sourceName,
        title,
        author: $el.find('author name, dc\\:creator').first().text().trim() || sourceName,
        cover: absCover ? proxyImageUrl(absCover, url) : './favicon.svg',
        status: 'ongoing',
        genres: ['Komik'],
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

  // 3. HTML Comic Website Smart Parser (strictly filtered to comics only)
  const $ = cheerio.load(text);
  // Strip non-comic site chrome, ads, announcements, and widgets before scanning
  $('header, footer, nav, aside, .sidebar, #sidebar, .widget, .ads, .iklan, .banner, .promo, .announcement, .comments, #comments, .social, .share').remove();

  const candidates = [];
  const seenHref = new Set();
  const seenTitle = new Set();

  const cardSelectors = [
    '.ls4',
    '.ls2',
    '.bge',
    '.listupd .bs .bsx',
    '.bs .bsx',
    '.utao .uta',
    '.page-item-detail',
    '.list-update_item',
    '.manga-item',
    '.comic-item',
    '.series-card',
  ];

  const collectFromNodes = (nodes, requireSeriesPath = false) => {
    nodes.forEach((node) => {
      if (candidates.length >= 36) return;
      const $node = $(node);
      const $link = $node
        .find('.ls4j h3 a[href], .ls2j h3 a[href], .kan a[href], .bgei a[href], .tt a[href], a[href]')
        .first();
      const href = resolveAbsoluteUrl($link.attr('href'), url);
      if (!href || seenHref.has(href)) return;

      const coverAbs = pickBestCoverUrl($, $node, url);
      if (!coverAbs) return;

      const title =
        $node
          .find('.tt, .title, .ls4j h3, .ls2j h3, .kan h3, h2, h3, h4, .post-title')
          .first()
          .text()
          .replace(/\s+/g, ' ')
          .trim() ||
        $link.attr('title')?.trim() ||
        $node.find('img').first().attr('alt')?.trim() ||
        '';

      const normTitle = title.toLowerCase();
      if (seenTitle.has(normTitle)) return;
      if (!isValidComicCandidate({ href, title, baseUrl: url, requireSeriesPath })) return;

      const chapText =
        $node
          .find('.ls24, .epxs, .chapter, .ch, .latest-chap, .new1, .ep, .ls4s')
          .first()
          .text()
          .replace(/\s+/g, ' ')
          .trim() || '';
      const latestNum = extractChapterNumber(chapText, 1);

      seenHref.add(href);
      seenTitle.add(normTitle);
      candidates.push({
        id: `web-${candidates.length + 1}-${normTitle.replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
        sourceId,
        sourceName,
        title,
        author: sourceName,
        cover: proxyImageUrl(coverAbs, url),
        status: /tamat|completed|end/i.test($node.text()) ? 'completed' : 'ongoing',
        genres: ['Komik'],
        synopsis: 'Ketuk komik ini untuk memuat sinopsis dan daftar bab.',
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
    if (matched.length >= 2) {
      collectFromNodes(matched, false);
      if (candidates.length >= 6) break;
    }
  }

  // Strict fallback: ONLY accept links whose URL explicitly matches a comic series path
  if (candidates.length < 4) {
    $('a[href]').each((_i, el) => {
      if (candidates.length >= 30) return;
      const $a = $(el);
      const href = resolveAbsoluteUrl($a.attr('href'), url);
      if (!href || seenHref.has(href)) return;
      const coverAbs = pickBestCoverUrl($, $a, url);
      if (!coverAbs) return;

      const title = (
        $a.attr('title') ||
        $a.find('img').first().attr('alt') ||
        $a.text()
      )
        .replace(/\s+/g, ' ')
        .trim();
      const normTitle = title.toLowerCase();
      if (seenTitle.has(normTitle)) return;
      if (!isValidComicCandidate({ href, title, baseUrl: url, requireSeriesPath: true })) return;

      seenHref.add(href);
      seenTitle.add(normTitle);
      candidates.push({
        id: `web-${candidates.length + 1}-${normTitle.replace(/[^a-z0-9]+/g, '-').slice(0, 32)}`,
        sourceId,
        sourceName,
        title,
        author: sourceName,
        cover: proxyImageUrl(coverAbs, url),
        status: 'ongoing',
        genres: ['Komik'],
        synopsis: 'Ketuk untuk memuat daftar bab.',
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
 * Parse comic detail page: high-res cover, synopsis, genres, and strictly filtered chapters.
 */
export function parseUniversalDetail({ text, url }) {
  const $ = cheerio.load(text);

  // Extract crisp HD cover from detail page if available
  const ogImg = resolveAbsoluteUrl($('meta[property="og:image"]').attr('content'), url);
  const domCover = pickBestCoverUrl(
    $,
    $('.ims, .thumb, .summary_image, .series-thumb, .komik_info-content-thumbnail').first(),
    url
  );
  const bestDetailCover =
    domCover || (ogImg && !COVER_NOISE_RE.test(ogImg) ? ogImg : '');

  const synopsis =
    $('.entry-content[itemprop="description"], .summary__content, .desc, .sinopsis, .description-summary, #Sinopsis p')
      .first()
      .text()
      .replace(/\s+/g, ' ')
      .trim() || '';

  const genres = [];
  $('.mgen a, .genres-content a, .genre-info a, .genre li a, .genre a, a[rel="tag"]').each((_i, el) => {
    const g = $(el).text().trim();
    if (g && g.length < 28 && !genres.includes(g)) genres.push(g);
  });

  const chapters = [];
  const seenCh = new Set();
  const chapterSelectors = [
    '#Daftar_Chapter td.judulseries a[href]',
    '#Daftar_Chapter a[href]',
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
      if (!isSameSite(href, url) || NON_COMIC_URL_RE.test(href)) return;

      const rawTitle =
        $a.find('.chapternum, .chapter-title').first().text().trim() ||
        $a.text().replace(/\s+/g, ' ').trim();
      if (!rawTitle || rawTitle.length < 2 || NON_COMIC_TITLE_RE.test(rawTitle)) return;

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
    cover: bestDetailCover ? proxyImageUrl(bestDetailCover, url) : undefined,
    synopsis,
    genres: genres.slice(0, 6),
    chapters: chapters.slice(0, 200),
  };
}

/**
 * Extract strictly comic panel images from a chapter page (no ads, banners, or UI chrome).
 */
export function parseUniversalPages({ text, url }) {
  const pages = [];
  const seen = new Set();

  const addPage = (rawUrl) => {
    const abs = resolveAbsoluteUrl(rawUrl, url);
    if (!abs || seen.has(abs) || PANEL_NOISE_RE.test(abs)) return;
    seen.add(abs);
    pages.push({
      index: pages.length,
      url: proxyImageUrl(abs, url),
      alt: `Halaman ${pages.length + 1}`,
    });
  };

  // 1a. Themesia / MangaStream "images":[...] array inside script tags
  const imagesArrayMatches = text.matchAll(/"images"\s*:\s*(\[\s*"https?:[^[\]]+?"\s*\])/gi);
  for (const m of imagesArrayMatches) {
    try {
      const arr = JSON.parse(m[1]);
      if (Array.isArray(arr) && arr.length >= 2) {
        arr.forEach((u) => {
          if (typeof u === 'string') addPage(u.replace(/\\\//g, '/'));
        });
        if (pages.length >= 2) return pages;
      }
    } catch {
      // Ignore malformed JSON match
    }
  }

  // 1b. Madara chapter_preloaded_images
  const preloadedMatch = text.match(/chapter_preloaded_images\s*=\s*(\[[\s\S]*?\])/i);
  if (preloadedMatch) {
    try {
      const arr = JSON.parse(preloadedMatch[1]);
      if (Array.isArray(arr)) {
        arr.forEach((item) => {
          if (typeof item === 'string') addPage(item);
          else if (item && typeof item.src === 'string') addPage(item.src);
        });
        if (pages.length >= 2) return pages;
      }
    } catch {
      // Ignore
    }
  }

  const $ = cheerio.load(text);

  const collectFromContainer = ($container) => {
    $container.find('img').each((_i, img) => {
      const $img = $(img);
      if (isTinyIconImg($img)) return;
      const raw = pickImageAttr($img);
      if (raw) addPage(raw);
    });
    $container.find('noscript').each((_i, ns) => {
      const inner = $(ns).html() || $(ns).text() || '';
      if (!inner.includes('<img')) return;
      const $ns = cheerio.load(inner);
      $ns('img').each((_j, img) => {
        const $img = $ns(img);
        if (isTinyIconImg($img)) return;
        const raw = pickImageAttr($img);
        if (raw) addPage(raw);
      });
    });
  };

  // 2. Dedicated reader containers
  const containerSelectors = [
    '#Baca_Komik',
    '#readerarea',
    '.reader-area',
    '#chimg',
    '#chimg-auh',
    '.reading-content',
    '.chapter-content',
    '.container-chapter-reader',
    '.main-reading-area',
    '.entry-content',
    'article',
  ];

  for (const sel of containerSelectors) {
    const $container = $(sel);
    if ($container.length === 0) continue;
    collectFromContainer($container);
    if (pages.length >= 2) return pages;
    pages.length = 0;
    seen.clear();
  }

  // 3. Smart fallback excluding site chrome, sidebars, and ads
  const $body = $('body').clone();
  $body.find('header, footer, nav, aside, .sidebar, #sidebar, .related, .comments, #comments, .widget, .ads, .iklan').remove();
  $body.find('img.ww, img.kl, img[data-src], img[data-lazy-src], img[src]').each((_i, img) => {
    const $img = $(img);
    if (isTinyIconImg($img)) return;
    const raw = pickImageAttr($img);
    if (!raw) return;
    if (/\.(?:jpe?g|png|webp|avif)(?:[?#].*)?$/i.test(raw) || /cdn|img|chapter|komik|manga|manhwa|uploads/i.test(raw)) {
      addPage(raw);
    }
  });

  return pages;
}
