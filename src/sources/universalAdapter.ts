import type {
  Chapter,
  ComicItem,
  ComicPage,
  ComicSourceAdapter,
  ComicSourceConfig,
  ComicStatus,
} from '../types/comic';
import {
  parseHtmlCatalogClient,
  parseHtmlDetailClient,
  parseHtmlPagesClient,
} from './clientHtmlParser';

interface RawJsonChapter {
  id?: string;
  number?: number;
  title?: string;
  publishedAt?: string;
  pages?: string[];
  url?: string;
}

interface RawJsonComic {
  id?: string;
  title?: string;
  name?: string;
  author?: string;
  cover?: string;
  status?: string;
  genres?: string[];
  synopsis?: string;
  description?: string;
  updatedAt?: string;
  chapters?: RawJsonChapter[];
  url?: string;
}

function normalizeStatus(status?: string): ComicStatus {
  if (status === 'completed' || status === 'hiatus') return status;
  return 'ongoing';
}

function mapDirectJsonCatalog(
  payload: unknown,
  config: ComicSourceConfig
): ComicItem[] {
  const rawList: RawJsonComic[] = Array.isArray(payload)
    ? (payload as RawJsonComic[])
    : payload &&
        typeof payload === 'object' &&
        Array.isArray((payload as { comics?: RawJsonComic[] }).comics)
      ? (payload as { comics: RawJsonComic[] }).comics
      : [];

  return rawList
    .filter((item) => Boolean(item?.title || item?.name))
    .map((item, idx) => {
      const comicId = item.id || `item-${idx + 1}`;
      const chapters: Chapter[] = (item.chapters ?? []).map((ch, cIdx) => {
        const pages = ch.pages ?? [];
        return {
          id: ch.id || `${comicId}-ch-${ch.number ?? cIdx + 1}`,
          number: typeof ch.number === 'number' ? ch.number : cIdx + 1,
          title: ch.title || `Bab ${ch.number ?? cIdx + 1}`,
          publishedAt: ch.publishedAt || 'Baru',
          pageCount: pages.length,
          pages,
          url: ch.url,
        };
      });

      return {
        id: comicId,
        sourceId: config.id,
        sourceName: config.name,
        title: item.title || item.name || 'Tanpa Judul',
        author: item.author || config.name,
        cover: item.cover || './assets/covers/senja-kyoto.jpg',
        status: normalizeStatus(item.status),
        genres:
          Array.isArray(item.genres) && item.genres.length > 0 ? item.genres : ['Komik'],
        synopsis: item.synopsis || item.description || 'Belum ada sinopsis.',
        updatedAt: item.updatedAt || 'Baru',
        latestChapterNumber: chapters.reduce((m, c) => Math.max(m, c.number), 1),
        chapters,
        url: item.url,
        detailLoaded: chapters.length > 0,
      };
    });
}

function createWebPortalFallbackCard(config: ComicSourceConfig): ComicItem {
  let host = config.baseUrl;
  try {
    host = new URL(config.baseUrl).hostname.replace(/^www\./, '');
  } catch {
    // Keep baseUrl
  }

  return {
    id: `portal-${config.id}`,
    sourceId: config.id,
    sourceName: config.name,
    title: config.name,
    author: host,
    cover: './assets/covers/menara-kabut.jpg',
    status: 'ongoing',
    genres: ['Web Komik'],
    synopsis: `Buka dan baca komik langsung dari ${config.baseUrl} di dalam Koma dengan filter kenyamanan mata.`,
    updatedAt: 'Baca Langsung',
    latestChapterNumber: 1,
    chapters: [],
    url: config.baseUrl,
    detailLoaded: true,
    isWebPortal: true,
  };
}

/**
 * Races multiple public CORS bridges in parallel with a tight timeout
 * so static GitHub Pages loads external comic websites quickly.
 */
async function fetchTextViaCorsBridge(targetUrl: string): Promise<string | null> {
  const bridges: Array<() => Promise<string>> = [
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      try {
        const res = await fetch(
          `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!text || text.length < 100) throw new Error('Empty');
        return text;
      } finally {
        clearTimeout(timer);
      }
    },
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      try {
        const res = await fetch(
          `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(targetUrl)}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!text || text.length < 100) throw new Error('Empty');
        return text;
      } finally {
        clearTimeout(timer);
      }
    },
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6500);
      try {
        const res = await fetch(
          `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!text || text.length < 100) throw new Error('Empty');
        return text;
      } finally {
        clearTimeout(timer);
      }
    },
  ];

  try {
    return await Promise.any(bridges.map((fn) => fn()));
  } catch {
    return null;
  }
}

/**
 * Universal adapter:
 * 1) Uses Koma backend /api/source/* when running with server/index.mjs
 * 2) Uses direct fetch for CORS-enabled JSON feeds / raw GitHub repos
 * 3) Races browser CORS bridges + DOMParser HTML comic scraper on GitHub Pages
 * 4) Always falls back to a Direct Web Portal card for added websites so they
 *    NEVER disappear from Beranda / Pustaka even if the site blocks scraping.
 */
export function createUniversalAdapter(config: ComicSourceConfig): ComicSourceAdapter {
  return {
    config,
    async getCatalog(): Promise<ComicItem[]> {
      // 1. Try Koma backend universal scraper/proxy if running
      try {
        const params = new URLSearchParams({
          url: config.baseUrl,
          sourceId: config.id,
          sourceName: config.name,
        });
        const res = await fetch(`/api/source/catalog?${params.toString()}`);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('json')) {
          const payload = (await res.json()) as { comics?: ComicItem[] };
          if (payload.comics && payload.comics.length > 0) {
            return payload.comics;
          }
        }
      } catch {
        // Static hosting fallback below
      }

      // 2. Try direct JSON fetch (works for raw.githubusercontent.com & CORS JSON APIs)
      if (config.kind === 'json-feed' || config.baseUrl.endsWith('.json')) {
        try {
          const directRes = await fetch(config.baseUrl);
          if (directRes.ok) {
            const payload = (await directRes.json()) as unknown;
            const mapped = mapDirectJsonCatalog(payload, config);
            if (mapped.length > 0) return mapped;
          }
        } catch {
          // Continue to CORS bridge
        }
      }

      // 3. Static GitHub Pages fallback: fetch website HTML via parallel CORS bridges & parse in browser
      const text = await fetchTextViaCorsBridge(config.baseUrl);
      if (text) {
        const trimmed = text.trim();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed) as unknown;
            const jsonComics = mapDirectJsonCatalog(parsed, config);
            if (jsonComics.length > 0) return jsonComics;
          } catch {
            // Fall through to HTML parsing
          }
        }

        const htmlComics = parseHtmlCatalogClient(text, config.baseUrl, config.id, config.name);
        if (htmlComics.length > 0) {
          return htmlComics;
        }
      }

      // 4. Guaranteed Direct Web Portal card so the user's added site ALWAYS appears in Beranda & Pustaka
      if (config.baseUrl.startsWith('http')) {
        return [createWebPortalFallbackCard(config)];
      }

      return [];
    },

    async getChapterPages(_comic: ComicItem, chapter: Chapter): Promise<ComicPage[]> {
      if (chapter.pages && chapter.pages.length > 0) {
        return chapter.pages.map((url, index) => ({
          index,
          url,
          alt: `${chapter.title} — Halaman ${index + 1}`,
        }));
      }

      if (!chapter.url) return [];
      try {
        const params = new URLSearchParams({ url: chapter.url });
        const res = await fetch(`/api/source/pages?${params.toString()}`);
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ct.includes('json')) {
          const payload = (await res.json()) as { pages?: ComicPage[] };
          if (payload.pages && payload.pages.length > 0) return payload.pages;
        }
      } catch {
        // Fall through to client CORS bridge
      }

      const html = await fetchTextViaCorsBridge(chapter.url);
      if (!html) return [];
      return parseHtmlPagesClient(html, chapter.url);
    },
  };
}

export async function fetchComicDetailFromUrl(comic: ComicItem): Promise<ComicItem> {
  if (comic.detailLoaded || !comic.url) return comic;

  try {
    const params = new URLSearchParams({ url: comic.url });
    const res = await fetch(`/api/source/detail?${params.toString()}`);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && ct.includes('json')) {
      const payload = (await res.json()) as {
        synopsis?: string;
        genres?: string[];
        chapters?: Chapter[];
      };
      const chapters =
        payload.chapters && payload.chapters.length > 0 ? payload.chapters : comic.chapters;
      return {
        ...comic,
        synopsis: payload.synopsis || comic.synopsis,
        genres: payload.genres && payload.genres.length > 0 ? payload.genres : comic.genres,
        chapters,
        latestChapterNumber: chapters.reduce(
          (m, c) => Math.max(m, c.number),
          comic.latestChapterNumber
        ),
        detailLoaded: true,
      };
    }
  } catch {
    // Fall through to client CORS bridge
  }

  const html = await fetchTextViaCorsBridge(comic.url);
  if (!html) return { ...comic, detailLoaded: true };
  const parsed = parseHtmlDetailClient(html, comic.url);
  const chapters = parsed.chapters.length > 0 ? parsed.chapters : comic.chapters;
  return {
    ...comic,
    synopsis: parsed.synopsis || comic.synopsis,
    genres: parsed.genres.length > 0 ? parsed.genres : comic.genres,
    chapters,
    latestChapterNumber: chapters.reduce(
      (m, c) => Math.max(m, c.number),
      comic.latestChapterNumber
    ),
    detailLoaded: true,
  };
}
