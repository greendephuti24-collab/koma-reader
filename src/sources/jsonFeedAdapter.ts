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
}

interface RawJsonComic {
  id?: string;
  title?: string;
  author?: string;
  cover?: string;
  status?: string;
  genres?: string[];
  synopsis?: string;
  updatedAt?: string;
  chapters?: RawJsonChapter[];
}

interface RawJsonCatalog {
  name?: string;
  comics?: RawJsonComic[];
}

function normalizeStatus(status?: string): ComicStatus {
  if (status === 'completed' || status === 'hiatus') return status;
  return 'ongoing';
}

function wrapImageUrl(rawUrl: string, useProxy?: boolean, referer?: string): string {
  if (!useProxy || !rawUrl.startsWith('http')) return rawUrl;
  const params = new URLSearchParams({ url: rawUrl });
  if (referer) params.set('referer', referer);
  return `/api/proxy/image?${params.toString()}`;
}

export function createJsonFeedAdapter(config: ComicSourceConfig): ComicSourceAdapter {
  return {
    config,
    async getCatalog(): Promise<ComicItem[]> {
      const endpoint = config.useProxy
        ? `/api/proxy/json?url=${encodeURIComponent(config.baseUrl)}`
        : config.baseUrl;

      const res = await fetch(endpoint);
      if (!res.ok) {
        throw new Error(`Sumber "${config.name}" merespons HTTP ${res.status}`);
      }

      const payload = (await res.json()) as RawJsonCatalog | RawJsonComic[];
      const rawComics = Array.isArray(payload) ? payload : payload.comics ?? [];

      return rawComics
        .filter((item) => Boolean(item.title))
        .map((item, idx) => {
          const comicId = item.id || `item-${idx + 1}`;
          const chapters: Chapter[] = (item.chapters ?? []).map((ch, cIdx) => {
            const pages = (ch.pages ?? []).map((p) =>
              wrapImageUrl(p, config.useProxy, config.baseUrl)
            );
            return {
              id: ch.id || `${comicId}-ch-${ch.number ?? cIdx + 1}`,
              number: typeof ch.number === 'number' ? ch.number : cIdx + 1,
              title: ch.title || `Bab ${ch.number ?? cIdx + 1}`,
              publishedAt: ch.publishedAt || 'Baru ditambahkan',
              pageCount: pages.length,
              pages,
            };
          });

          const latestChapterNumber = chapters.reduce(
            (max, ch) => (ch.number > max ? ch.number : max),
            0
          );

          return {
            id: comicId,
            sourceId: config.id,
            sourceName: config.name,
            title: item.title || 'Tanpa Judul',
            author: item.author || 'Pengarang Tidak Diketahui',
            cover: item.cover
              ? wrapImageUrl(item.cover, config.useProxy, config.baseUrl)
              : './assets/covers/senja-kyoto.jpg',
            status: normalizeStatus(item.status),
            genres: Array.isArray(item.genres) && item.genres.length > 0 ? item.genres : ['Umum'],
            synopsis: item.synopsis || 'Belum ada sinopsis dari sumber ini.',
            updatedAt: item.updatedAt || 'Baru saja',
            latestChapterNumber,
            chapters,
          };
        });
    },

    async getChapterPages(_comic: ComicItem, chapter: Chapter): Promise<ComicPage[]> {
      return (chapter.pages ?? []).map((url, index) => ({
        index,
        url,
        alt: `${chapter.title} — Halaman ${index + 1}`,
      }));
    },
  };
}
