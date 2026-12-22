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

function wrapStaticImg(imgUrl: string): string {
  if (!imgUrl || imgUrl.startsWith('/') || imgUrl.startsWith('./') || imgUrl.startsWith('data:')) {
    return imgUrl;
  }
  return `https://wsrv.nl/?url=${encodeURIComponent(imgUrl)}&we`;
}

function isMangaDexUrl(url: string): boolean {
  return /(?:^https?:\/\/)?(?:www\.|api\.)?mangadex\.org/i.test(url);
}

/**
 * Native MangaDex API extractor (Indonesian + English chapters, covers, and pages).
 */
async function fetchMangaDexCatalog(config: ComicSourceConfig): Promise<ComicItem[]> {
  const apiUrl =
    'https://api.mangadex.org/manga?limit=24&includes[]=cover_art&includes[]=author&order[latestUploadedChapter]=desc&contentRating[]=safe&contentRating[]=suggestive&availableTranslatedLanguage[]=id&availableTranslatedLanguage[]=en';

  const res = await fetch(apiUrl);
  if (!res.ok) throw new Error(`MangaDex API mengembalikan HTTP ${res.status}`);
  const payload = (await res.json()) as {
    data?: Array<{
      id: string;
      attributes: {
        title: Record<string, string>;
        description: Record<string, string>;
        status?: string;
        lastChapter?: string;
        updatedAt?: string;
        tags?: Array<{ attributes?: { name?: Record<string, string> } }>;
      };
      relationships?: Array<{
        type: string;
        attributes?: { fileName?: string; name?: string };
      }>;
    }>;
  };

  return (payload.data ?? []).map((manga) => {
    const attr = manga.attributes;
    const title =
      attr.title.id ||
      attr.title.en ||
      Object.values(attr.title)[0] ||
      'Tanpa Judul';
    const synopsis =
      attr.description.id ||
      attr.description.en ||
      Object.values(attr.description)[0] ||
      'Sinopsis belum tersedia.';
    const coverRel = manga.relationships?.find((r) => r.type === 'cover_art');
    const authorRel = manga.relationships?.find((r) => r.type === 'author');
    const fileName = coverRel?.attributes?.fileName;
    const rawCover = fileName
      ? `https://uploads.mangadex.org/covers/${manga.id}/${fileName}.512.jpg`
      : '';
    const genres = (attr.tags ?? [])
      .map((t) => t.attributes?.name?.en)
      .filter((x): x is string => Boolean(x))
      .slice(0, 4);

    return {
      id: manga.id,
      sourceId: config.id,
      sourceName: config.name,
      title,
      author: authorRel?.attributes?.name || 'MangaDex',
      cover: rawCover ? wrapStaticImg(rawCover) : './favicon.svg',
      status: normalizeStatus(attr.status),
      genres: genres.length > 0 ? genres : ['Manga'],
      synopsis,
      updatedAt: attr.updatedAt ? attr.updatedAt.slice(0, 10) : 'Terbaru',
      latestChapterNumber: Number(attr.lastChapter) || 1,
      chapters: [],
      url: `mangadex://manga/${manga.id}`,
      detailLoaded: false,
    };
  });
}

async function fetchMangaDexChapters(mangaId: string): Promise<Chapter[]> {
  const url = `https://api.mangadex.org/manga/${mangaId}/feed?limit=80&translatedLanguage[]=id&translatedLanguage[]=en&order[chapter]=desc&contentRating[]=safe&contentRating[]=suggestive`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const payload = (await res.json()) as {
    data?: Array<{
      id: string;
      attributes: {
        chapter?: string;
        title?: string;
        translatedLanguage?: string;
        publishAt?: string;
        pages?: number;
      };
    }>;
  };

  return (payload.data ?? [])
    .filter((ch) => (ch.attributes.pages ?? 0) > 0)
    .map((ch, idx) => {
      const num = Number(ch.attributes.chapter) || idx + 1;
      const lang = (ch.attributes.translatedLanguage || 'en').toUpperCase();
      const chTitle = ch.attributes.title
        ? `${ch.attributes.title} [${lang}]`
        : `Bab ${ch.attributes.chapter || num} [${lang}]`;
      return {
        id: ch.id,
        number: num,
        title: chTitle,
        publishedAt: ch.attributes.publishAt ? ch.attributes.publishAt.slice(0, 10) : 'Tersedia',
        pageCount: ch.attributes.pages ?? 0,
        url: `mangadex://chapter/${ch.id}`,
      };
    });
}

async function fetchMangaDexPages(chapterId: string): Promise<ComicPage[]> {
  const res = await fetch(`https://api.mangadex.org/at-home/server/${chapterId}`);
  if (!res.ok) return [];
  const payload = (await res.json()) as {
    baseUrl?: string;
    chapter?: { hash?: string; dataSaver?: string[]; data?: string[] };
  };
  const baseUrl = payload.baseUrl;
  const hash = payload.chapter?.hash;
  const files = payload.chapter?.dataSaver?.length
    ? payload.chapter.dataSaver
    : payload.chapter?.data ?? [];
  const mode = payload.chapter?.dataSaver?.length ? 'data-saver' : 'data';

  if (!baseUrl || !hash) return [];
  return files.map((file, idx) => ({
    index: idx,
    url: `${baseUrl}/${mode}/${hash}/${file}`,
    alt: `Halaman ${idx + 1}`,
  }));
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
        const pages = (ch.pages ?? []).map(wrapStaticImg);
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
        cover: item.cover ? wrapStaticImg(item.cover) : './favicon.svg',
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
 * Races multiple public CORS bridges in parallel with a tight timeout
 * to extract raw HTML/JSON from comic websites on static GitHub Pages.
 */
async function fetchTextViaCorsBridge(targetUrl: string): Promise<string | null> {
  const bridges: Array<() => Promise<string>> = [
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const res = await fetch(
          `https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as { contents?: string };
        if (!json.contents || json.contents.length < 100) throw new Error('Empty');
        return json.contents;
      } finally {
        clearTimeout(timer);
      }
    },
    async () => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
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
      const timer = setTimeout(() => controller.abort(), 7000);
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
 * Pure native comic extractor — NEVER shows original website UI or iframes.
 * Only extracts comics, covers, chapters, and pages into Koma's own UI.
 */
export function createUniversalAdapter(config: ComicSourceConfig): ComicSourceAdapter {
  return {
    config,
    async getCatalog(): Promise<ComicItem[]> {
      // 0. Native MangaDex API
      if (isMangaDexUrl(config.baseUrl)) {
        return fetchMangaDexCatalog(config);
      }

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

      // 2. Direct JSON fetch (raw GitHub repos & CORS JSON feeds)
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

      // 3. Static GitHub Pages HTML/JSON extraction via parallel CORS bridges
      const text = await fetchTextViaCorsBridge(config.baseUrl);
      if (!text) {
        throw new Error(
          `Situs "${config.name}" memblokir penarikan katalog langsung dari browser (CORS/Cloudflare).`
        );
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

      const htmlComics = parseHtmlCatalogClient(text, config.baseUrl, config.id, config.name);
      if (htmlComics.length === 0) {
        throw new Error(
          `Tidak ditemukan daftar komik yang bisa diekstrak dari "${config.name}" (kemungkinan dilindungi Cloudflare atau butuh adapter khusus).`
        );
      }
      return htmlComics;
    },

    async getChapterPages(_comic: ComicItem, chapter: Chapter): Promise<ComicPage[]> {
      if (chapter.url?.startsWith('mangadex://chapter/')) {
        const chapterId = chapter.url.replace('mangadex://chapter/', '');
        return fetchMangaDexPages(chapterId);
      }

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

  if (comic.url.startsWith('mangadex://manga/')) {
    const mangaId = comic.url.replace('mangadex://manga/', '');
    const chapters = await fetchMangaDexChapters(mangaId);
    return {
      ...comic,
      chapters,
      latestChapterNumber: chapters.reduce(
        (m, c) => Math.max(m, c.number),
        comic.latestChapterNumber
      ),
      detailLoaded: true,
    };
  }

  try {
    const params = new URLSearchParams({ url: comic.url });
    const res = await fetch(`/api/source/detail?${params.toString()}`);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && ct.includes('json')) {
      const payload = (await res.json()) as {
        cover?: string;
        synopsis?: string;
        genres?: string[];
        chapters?: Chapter[];
      };
      const chapters =
        payload.chapters && payload.chapters.length > 0 ? payload.chapters : comic.chapters;
      return {
        ...comic,
        cover: payload.cover || comic.cover,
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
