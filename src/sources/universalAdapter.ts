import type {
  Chapter,
  ComicItem,
  ComicPage,
  ComicSourceAdapter,
  ComicSourceConfig,
  ComicStatus,
} from '../types/comic';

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
 * Universal adapter: uses Koma's local proxy server (/api/source/*) when available,
 * and gracefully falls back to direct JSON fetch on static hosts like GitHub Pages.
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
        // Ignore and fall back to direct client fetch (static GitHub Pages)
      }

      // 2. Direct client-side JSON catalog fetch (works on GitHub Pages for CORS-enabled JSON/raw GitHub)
      const directRes = await fetch(config.baseUrl);
      if (!directRes.ok) {
        throw new Error(`Sumber "${config.name}" mengembalikan HTTP ${directRes.status}`);
      }
      const payload = (await directRes.json()) as unknown;
      return mapDirectJsonCatalog(payload, config);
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
        if (!res.ok || !ct.includes('json')) return [];
        const payload = (await res.json()) as { pages?: ComicPage[] };
        return payload.pages ?? [];
      } catch {
        return [];
      }
    },
  };
}

export async function fetchComicDetailFromUrl(comic: ComicItem): Promise<ComicItem> {
  if (comic.detailLoaded || !comic.url) return comic;
  try {
    const params = new URLSearchParams({ url: comic.url });
    const res = await fetch(`/api/source/detail?${params.toString()}`);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || !ct.includes('json')) return comic;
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
      latestChapterNumber: chapters.reduce((m, c) => Math.max(m, c.number), comic.latestChapterNumber),
      detailLoaded: true,
    };
  } catch {
    return comic;
  }
}
