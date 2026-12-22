import type { Chapter, ComicItem, ComicPage } from '../types/comic';

function resolveAbs(href: string | null | undefined, baseUrl: string): string {
  if (!href) return '';
  const clean = href.trim();
  if (!clean || clean.startsWith('data:') || clean.startsWith('javascript:')) return '';
  try {
    return new URL(clean, baseUrl).toString();
  } catch {
    return '';
  }
}

function pickImgSrc(img: Element | null): string {
  if (!img) return '';
  const attrs = ['data-src', 'data-lazy-src', 'data-original', 'data-cfsrc', 'data-litespeed-src', 'src'];
  for (const attr of attrs) {
    const val = img.getAttribute(attr);
    if (val && !val.startsWith('data:image/svg') && !val.startsWith('data:image/gif')) {
      return val.trim();
    }
  }
  return '';
}

function wrapStaticImage(imgUrl: string): string {
  if (!imgUrl || imgUrl.startsWith('/') || imgUrl.startsWith('./') || imgUrl.startsWith('data:')) {
    return imgUrl;
  }
  return `https://wsrv.nl/?url=${encodeURIComponent(imgUrl)}&we`;
}

function extractChapNum(text: string, fallback: number): number {
  const match =
    text.match(/(?:ch(?:apter)?|bab|ep(?:isode)?)\s*[.:#-]?\s*(\d+(?:\.\d+)?)/i) ||
    text.match(/\b(\d+(?:\.\d+)?)\b/);
  return match ? Number(match[1]) : fallback;
}

/**
 * Pure browser DOMParser extractor for Indonesian & international HTML comic websites:
 * - Komiku (.ls4, .ls2, .bge, #Daftar_Chapter, #Baca_Komik)
 * - Themesia / MangaStream / ManhwaLand / Komikcast / Westmanga (.bs .bsx, .utao .uta, #chapterlist, ts_reader.run)
 * - Madara / WP-Manga (.page-item-detail, .wp-manga-chapter, .reading-content)
 */
export function parseHtmlCatalogClient(
  html: string,
  baseUrl: string,
  sourceId: string,
  sourceName: string
): ComicItem[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const candidates: ComicItem[] = [];
  const seenHref = new Set<string>();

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
    'article',
  ];

  const collect = (nodes: Element[]) => {
    for (const node of nodes) {
      if (candidates.length >= 36) break;
      const link =
        node.querySelector('.ls4j h3 a[href], .ls2j h3 a[href], .kan a[href], a[href]');
      const href = resolveAbs(link?.getAttribute('href'), baseUrl);
      if (!href || seenHref.has(href)) continue;

      const img = node.querySelector('img');
      const coverAbs = resolveAbs(pickImgSrc(img), baseUrl);
      if (!coverAbs || /logo|icon|avatar|banner|ads/i.test(coverAbs)) continue;

      const titleEl = node.querySelector(
        '.tt, .title, .ls4j h3, .ls2j h3, .kan h3, h2, h3, h4, .post-title'
      );
      const title =
        titleEl?.textContent?.replace(/\s+/g, ' ').trim() ||
        link?.getAttribute('title')?.trim() ||
        img?.getAttribute('alt')?.trim() ||
        '';
      if (!title || title.length < 2) continue;

      const chapText =
        node
          .querySelector('.ls24, .epxs, .chapter, .ch, .latest-chap, .new1, .ep, .ls4s')
          ?.textContent?.replace(/\s+/g, ' ')
          .trim() || '';

      seenHref.add(href);
      candidates.push({
        id: `web-${candidates.length + 1}-${title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 32)}`,
        sourceId,
        sourceName,
        title,
        author: sourceName,
        cover: wrapStaticImage(coverAbs),
        status: /tamat|completed|end/i.test(node.textContent || '') ? 'completed' : 'ongoing',
        genres: ['Komik'],
        synopsis: 'Ketuk untuk memuat sinopsis dan daftar bab.',
        updatedAt: chapText || 'Terbaru',
        latestChapterNumber: extractChapNum(chapText, 1),
        chapters: [],
        url: href,
        detailLoaded: false,
      });
    }
  };

  for (const sel of cardSelectors) {
    const matched = Array.from(doc.querySelectorAll(sel));
    if (matched.length >= 3) {
      collect(matched);
      if (candidates.length >= 6) break;
    }
  }

  // Fallback scan: anchors wrapping meaningful cover images
  if (candidates.length < 4) {
    const anchors = Array.from(doc.querySelectorAll('a[href]'));
    for (const a of anchors) {
      if (candidates.length >= 28) break;
      const img = a.querySelector('img');
      if (!img) continue;
      const href = resolveAbs(a.getAttribute('href'), baseUrl);
      if (
        !href ||
        seenHref.has(href) ||
        /login|register|privacy|contact|discord|facebook|twitter|instagram|telegram/i.test(href)
      ) {
        continue;
      }
      const coverAbs = resolveAbs(pickImgSrc(img), baseUrl);
      if (!coverAbs || /logo|icon|avatar|banner|ads|svg/i.test(coverAbs)) continue;

      const title = (
        a.getAttribute('title') ||
        img.getAttribute('alt') ||
        a.textContent ||
        ''
      )
        .replace(/\s+/g, ' ')
        .trim();
      if (!title || title.length < 3 || title.length > 100) continue;

      seenHref.add(href);
      candidates.push({
        id: `web-${candidates.length + 1}-${title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 32)}`,
        sourceId,
        sourceName,
        title,
        author: sourceName,
        cover: wrapStaticImage(coverAbs),
        status: 'ongoing',
        genres: ['Komik'],
        synopsis: 'Ketuk untuk memuat sinopsis dan daftar bab.',
        updatedAt: 'Terbaru',
        latestChapterNumber: 1,
        chapters: [],
        url: href,
        detailLoaded: false,
      });
    }
  }

  return candidates;
}

export function parseHtmlDetailClient(
  html: string,
  baseUrl: string
): { synopsis: string; genres: string[]; chapters: Chapter[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  const synopsis =
    doc
      .querySelector(
        '.entry-content[itemprop="description"], .summary__content, .desc, .sinopsis, .description-summary, #Sinopsis p'
      )
      ?.textContent?.replace(/\s+/g, ' ')
      .trim() || '';

  const genres: string[] = [];
  doc
    .querySelectorAll('.mgen a, .genres-content a, .genre-info a, .genre li a, .genre a, a[rel="tag"]')
    .forEach((el) => {
      const g = el.textContent?.trim() || '';
      if (g && g.length < 28 && !genres.includes(g)) genres.push(g);
    });

  const chapters: Chapter[] = [];
  const seenCh = new Set<string>();
  const selectors = [
    '#Daftar_Chapter td.judulseries a[href]',
    '#Daftar_Chapter a[href]',
    '#chapterlist li a[href]',
    '.wp-manga-chapter a[href]',
    '.eplister li a[href]',
    '.clstyle li a[href]',
    '.chapter-list a[href]',
    '.list-chapter a[href]',
  ];

  const extractLinks = (links: Element[]) => {
    links.forEach((el, idx) => {
      const href = resolveAbs(el.getAttribute('href'), baseUrl);
      if (!href || seenCh.has(href)) return;
      const rawTitle =
        el.querySelector('.chapternum, .chapter-title')?.textContent?.trim() ||
        el.textContent?.replace(/\s+/g, ' ').trim() ||
        '';
      if (!rawTitle || rawTitle.length < 2) return;
      const dateText =
        el.querySelector('.chapterdate, .chapter-release-date')?.textContent?.trim() || 'Tersedia';
      const num = extractChapNum(rawTitle, links.length - idx);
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

  for (const sel of selectors) {
    const found = Array.from(doc.querySelectorAll(sel));
    if (found.length > 0) {
      extractLinks(found);
      break;
    }
  }

  if (chapters.length === 0) {
    const fallback = Array.from(doc.querySelectorAll('a[href]')).filter((el) => {
      const href = el.getAttribute('href') || '';
      const txt = el.textContent?.trim() || '';
      return (
        /(?:chapter|bab|ch-|ep-)/i.test(href) || /^(?:chapter|bab|ch\.?)\s*\d+/i.test(txt)
      );
    });
    extractLinks(fallback.slice(0, 120));
  }

  return {
    synopsis,
    genres: genres.slice(0, 6),
    chapters: chapters.slice(0, 200),
  };
}

export function parseHtmlPagesClient(html: string, baseUrl: string): ComicPage[] {
  // 1. Themesia / MangaStream inline JSON script: ts_reader.run({...})
  const tsMatch = html.match(/ts_reader\.run\(\s*(\{[\s\S]*?\})\s*\)/);
  if (tsMatch) {
    try {
      const data = JSON.parse(tsMatch[1]) as {
        sources?: Array<{ images?: string[] }>;
      };
      const imgs = data.sources?.[0]?.images ?? [];
      if (imgs.length > 0) {
        return imgs
          .map((u) => resolveAbs(u, baseUrl))
          .filter(Boolean)
          .map((abs, idx) => ({
            index: idx,
            url: wrapStaticImage(abs),
            alt: `Halaman ${idx + 1}`,
          }));
      }
    } catch {
      // Fall through to DOM image scan
    }
  }

  // 2. DOM image scan (Komiku #Baca_Komik, Madara .reading-content, MangaStream #readerarea)
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const selectors = [
    '#Baca_Komik img',
    '#readerarea img',
    '.reading-content img',
    '.chapter-content img',
    '.container-chapter-reader img',
    '.main-reading-area img',
    'article img',
  ];

  const pages: ComicPage[] = [];
  const seen = new Set<string>();

  for (const sel of selectors) {
    const imgs = Array.from(doc.querySelectorAll(sel));
    if (imgs.length >= 2) {
      for (const img of imgs) {
        const abs = resolveAbs(pickImgSrc(img), baseUrl);
        if (
          !abs ||
          seen.has(abs) ||
          /logo|icon|avatar|emoji|banner|discord|donate|kofi|patreon/i.test(abs)
        ) {
          continue;
        }
        seen.add(abs);
        pages.push({
          index: pages.length,
          url: wrapStaticImage(abs),
          alt: `Halaman ${pages.length + 1}`,
        });
      }
      if (pages.length > 0) break;
    }
  }

  return pages;
}
