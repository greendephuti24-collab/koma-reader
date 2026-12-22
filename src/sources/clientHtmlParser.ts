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
  const attrs = ['data-src', 'data-lazy-src', 'data-original', 'data-cfsrc', 'src'];
  for (const attr of attrs) {
    const val = img.getAttribute(attr);
    if (val && !val.startsWith('data:image/svg') && !val.startsWith('data:image/gif')) {
      return val.trim();
    }
  }
  return '';
}

function extractChapNum(text: string, fallback: number): number {
  const match =
    text.match(/(?:ch(?:apter)?|bab|ep(?:isode)?)\s*[.:#-]?\s*(\d+(?:\.\d+)?)/i) ||
    text.match(/\b(\d+(?:\.\d+)?)\b/);
  return match ? Number(match[1]) : fallback;
}

/**
 * Pure browser DOMParser extractor for HTML comic reading websites
 * (Madara, MangaStream, Komiku, Komikcast, WP-Manga, generic grids).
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
    '.bs .bsx',
    '.utao .uta',
    '.bge',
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
      const link = node.querySelector('a[href]');
      const href = resolveAbs(link?.getAttribute('href'), baseUrl);
      if (!href || seenHref.has(href)) continue;

      const img = node.querySelector('img');
      const coverAbs = resolveAbs(pickImgSrc(img), baseUrl);
      if (!coverAbs || /logo|icon|avatar|banner|ads/i.test(coverAbs)) continue;

      const titleEl = node.querySelector('.tt, .title, h2, h3, h4, .post-title, .kan h3');
      const title =
        titleEl?.textContent?.replace(/\s+/g, ' ').trim() ||
        link?.getAttribute('title')?.trim() ||
        img?.getAttribute('alt')?.trim() ||
        '';
      if (!title || title.length < 2) continue;

      const chapText =
        node.querySelector('.epxs, .chapter, .ch, .latest-chap, .new1, .ep')?.textContent?.trim() ||
        '';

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
        cover: coverAbs,
        status: /tamat|completed|end/i.test(node.textContent || '') ? 'completed' : 'ongoing',
        genres: ['Web Komik'],
        synopsis: `Dari ${sourceName}. Ketuk untuk memuat daftar bab atau baca langsung di web.`,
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
        cover: coverAbs,
        status: 'ongoing',
        genres: ['Web Komik'],
        synopsis: `Dari ${sourceName}. Ketuk untuk memuat daftar bab atau baca langsung di web.`,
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
    .querySelectorAll('.mgen a, .genres-content a, .genre-info a, .genre a, a[rel="tag"]')
    .forEach((el) => {
      const g = el.textContent?.trim() || '';
      if (g && g.length < 28 && !genres.includes(g)) genres.push(g);
    });

  const chapters: Chapter[] = [];
  const seenCh = new Set<string>();
  const selectors = [
    '#chapterlist li a[href]',
    '#Daftar_Chapter a[href]',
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
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const selectors = [
    '#readerarea img',
    '#Baca_Komik img',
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
          url: abs,
          alt: `Halaman ${pages.length + 1}`,
        });
      }
      if (pages.length > 0) break;
    }
  }

  return pages;
}
