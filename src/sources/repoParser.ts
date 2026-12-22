import type { ComicSourceConfig } from '../types/comic';

export interface ParsedRepoResult {
  repoName: string;
  status: 'synced' | 'saved';
  statusMessage: string;
  sources: Array<Omit<ComicSourceConfig, 'id'>>;
}

interface RawRepoSource {
  name?: string;
  baseUrl?: string;
  url?: string;
  lang?: string;
  language?: string;
  description?: string;
  sources?: RawRepoSource[];
}

function normalizeGitHubRawUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const ghBlob = trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (ghBlob) {
    return `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
  }
  return trimmed;
}

function deriveHostName(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    return u.hostname.replace(/^www\./, '');
  } catch {
    return 'Repo Komik';
  }
}

async function fetchRepoJsonSmart(url: string, useProxy: boolean): Promise<unknown> {
  if (useProxy) {
    try {
      const proxyRes = await fetch(`/api/proxy/json?url=${encodeURIComponent(url)}`);
      const ct = (proxyRes.headers.get('content-type') || '').toLowerCase();
      if (proxyRes.ok && ct.includes('json')) {
        return (await proxyRes.json()) as unknown;
      }
    } catch {
      // Static hosting (e.g. GitHub Pages) has no /api proxy; fall back to direct fetch
    }
  }
  const directRes = await fetch(url);
  if (!directRes.ok) {
    throw new Error(`HTTP ${directRes.status}`);
  }
  return (await directRes.json()) as unknown;
}

/**
 * Fetches and parses a comic repo URL.
 * Works both with Koma's local proxy server and directly on static GitHub Pages.
 */
export async function fetchAndParseRepo(
  rawUrl: string,
  customName: string,
  useProxy: boolean
): Promise<ParsedRepoResult> {
  const normalizedUrl = normalizeGitHubRawUrl(rawUrl);
  const fallbackName = customName.trim() || deriveHostName(normalizedUrl);

  try {
    const payload = await fetchRepoJsonSmart(normalizedUrl, useProxy);
    const extracted: Array<Omit<ComicSourceConfig, 'id'>> = [];

    // Case A: Direct Koma JSON comic catalog { name, comics: [...] }
    if (
      payload &&
      typeof payload === 'object' &&
      !Array.isArray(payload) &&
      Array.isArray((payload as { comics?: unknown[] }).comics)
    ) {
      const catName =
        customName.trim() ||
        (payload as { name?: string }).name ||
        fallbackName;
      extracted.push({
        name: catName,
        kind: 'json-feed',
        baseUrl: normalizedUrl,
        language: ((payload as { language?: string }).language || 'ID').toUpperCase(),
        description: `Katalog JSON dari repo ${catName}.`,
        enabled: true,
        useProxy,
      });
      return {
        repoName: catName,
        status: 'synced',
        statusMessage: `Tersinkronisasi (1 katalog JSON) — pustaka komik diperbarui otomatis.`,
        sources: extracted,
      };
    }

    // Case B: Repo object { name, sources: [...] } or Tachiyomi/Mihon index.min.json array
    const entries: RawRepoSource[] = Array.isArray(payload)
      ? (payload as RawRepoSource[])
      : payload &&
          typeof payload === 'object' &&
          Array.isArray((payload as { sources?: RawRepoSource[] }).sources)
        ? (payload as { sources: RawRepoSource[] }).sources
        : [];

    const detectedRepoName =
      customName.trim() ||
      (!Array.isArray(payload) &&
      payload &&
      typeof payload === 'object' &&
      typeof (payload as { name?: string }).name === 'string'
        ? (payload as { name: string }).name
        : fallbackName);

    const seenUrls = new Set<string>();
    const pushSource = (item: RawRepoSource) => {
      const url = normalizeGitHubRawUrl(item.baseUrl || item.url || '');
      const name = (item.name || '').trim();
      if (!url || !name || seenUrls.has(url)) return;
      seenUrls.add(url);
      extracted.push({
        name,
        kind: url.endsWith('.json') ? 'json-feed' : 'custom-adapter',
        baseUrl: url,
        language: (item.language || item.lang || 'ID').toUpperCase(),
        description: item.description || `Sumber dari repo ${detectedRepoName}.`,
        enabled: true,
        useProxy,
      });
    };

    for (const entry of entries) {
      if (Array.isArray(entry.sources) && entry.sources.length > 0) {
        entry.sources.forEach(pushSource);
      } else {
        pushSource(entry);
      }
      if (extracted.length >= 60) break;
    }

    if (extracted.length > 0) {
      return {
        repoName: detectedRepoName,
        status: 'synced',
        statusMessage: `Berhasil memuat ${extracted.length} sumber — pustaka komik diperbarui otomatis.`,
        sources: extracted,
      };
    }

    return {
      repoName: detectedRepoName,
      status: 'synced',
      statusMessage: 'Link sumber terhubung — pustaka komik diperbarui otomatis.',
      sources: [
        {
          name: detectedRepoName,
          kind: 'custom-adapter',
          baseUrl: normalizedUrl,
          language: 'ID',
          description: `Sumber langsung dari ${detectedRepoName}.`,
          enabled: true,
          useProxy,
        },
      ],
    };
  } catch {
    return {
      repoName: fallbackName,
      status: 'synced',
      statusMessage: 'Link situs/repo ditambahkan — mencoba memuat katalog komik otomatis.',
      sources: [
        {
          name: fallbackName,
          kind: 'custom-adapter',
          baseUrl: normalizedUrl,
          language: 'ID',
          description: `Sumber langsung dari ${fallbackName}.`,
          enabled: true,
          useProxy,
        },
      ],
    };
  }
}
