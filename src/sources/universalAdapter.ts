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

/**
 * Fetch remote HTML/JSON from a static browser host using public CORS bridges
 * when Koma's own /api proxy is not present (e.g. GitHub Pages).
 */
async function fetchTextViaCorsBridge(targetUrl: string): Promise<string | null> {
  const endpoints = [
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`,
  ];

  for (const endpoint of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 9000);
      const res = await fetch(endpoint, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const text = await res.text();
        if (text && text.length > 80) return text;
      }
    } catch {
      // Try next bridge
    }
  }
  return null;
}

/**
 * Universal adapter:
 * 1) Uses Koma backend /api/source/* when running with server/index.mjs
 * 2) Uses direct fetch for CORS-enabled JSON feeds / raw GitHub repos
 * 3) Falls back to client-side CORS bridge + DOMParser HTML comic scraper on GitHub Pages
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
          return payload.comics ?? [];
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
            return mapDirectJsonCatalog(payload, config);
          }
        } catch {
          // Continue to CORS bridge
        }
      }

      // 3. Static GitHub Pages fallback: fetch website HTML via CORS bridge & parse in browser
      const text = await fetchTextViaCorsBridge(config.baseUrl);
      if (!text) {
        // Graceful empty catalog for sites behind Cloudflare — still readable via Direct Web Viewer!
        return [];
      }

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

      return parseHtmlCatalogClient(text, config.baseUrl, config.id, config.name);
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
