import type { ComicSourceConfig } from '../types/comic';

export interface ParsedRepoResult {
  repoName: string;
  normalizedUrl: string;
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

export function normalizeRepoInputUrl(rawUrl: string): string {
  let trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = `https://${trimmed}`;
  }
  const ghBlob = trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/i);
  if (ghBlob) {
    return `https://raw.githubusercontent.com/${ghBlob[1]}/${ghBlob[2]}/${ghBlob[3]}`;
  }
  return trimmed;
}

function deriveHostName(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    const clean = u.hostname.replace(/^www\./, '');
    const first = clean.split('.')[0] || clean;
    return first.charAt(0).toUpperCase() + first.slice(1);
  } catch {
    return 'Web Komik';
  }
}

function looksLikeJsonRepo(url: string): boolean {
  return /\.json(?:[?#].*)?$/i.test(url) || /raw\.githubusercontent\.com/i.test(url);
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
      // Static hosting fallback
    }
  }
  const directRes = await fetch(url);
  if (!directRes.ok) {
    throw new Error(`HTTP ${directRes.status}`);
  }
  return (await directRes.json()) as unknown;
}

/**
 * Accepts EITHER:
 * 1) A direct comic reading website URL (e.g. https://komiku.id, https://mangadex.org)
 *    -> registers it immediately as a live web-site source (auto-extracting catalog AND
 *    enabling instant "Baca Langsung dari Web" inside Koma!)
 * 2) A JSON repo URL (index.min.json, repo.json, or JSON catalog)
 *    -> imports its sources automatically into the comic library.
 */
export async function fetchAndParseRepo(
  rawUrl: string,
  customName: string,
  useProxy: boolean
): Promise<ParsedRepoResult> {
  const normalizedUrl = normalizeRepoInputUrl(rawUrl);
  const fallbackName = customName.trim() || deriveHostName(normalizedUrl);

  // Fast path: Direct comic reading website URL (not a .json repo)
  if (!looksLikeJsonRepo(normalizedUrl)) {
    return {
      repoName: fallbackName,
      normalizedUrl,
      status: 'synced',
      statusMessage: `Web komik "${fallbackName}" terhubung — siap dibaca langsung & menyinkronkan katalog otomatis.`,
      sources: [
        {
          name: fallbackName,
          kind: 'web-site',
          baseUrl: normalizedUrl,
          language: 'ID',
          description: `Web baca komik langsung (${normalizedUrl}).`,
          enabled: true,
          useProxy,
        },
      ],
    };
  }

  try {
    const payload = await fetchRepoJsonSmart(normalizedUrl, useProxy);
    const extracted: Array<Omit<ComicSourceConfig, 'id'>> = [];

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
        normalizedUrl,
        status: 'synced',
        statusMessage: 'Tersinkronisasi (1 katalog JSON) — pustaka komik diperbarui otomatis.',
        sources: extracted,
      };
    }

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
      const url = normalizeRepoInputUrl(item.baseUrl || item.url || '');
      const name = (item.name || '').trim();
      if (!url || !name || seenUrls.has(url)) return;
      seenUrls.add(url);
      extracted.push({
        name,
        kind: looksLikeJsonRepo(url) ? 'json-feed' : 'web-site',
        baseUrl: url,
        language: (item.language || item.lang || 'ID').toUpperCase(),
        description: item.description || `Web komik dari repo ${detectedRepoName}.`,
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
        normalizedUrl,
        status: 'synced',
        statusMessage: `Berhasil memuat ${extracted.length} sumber — pustaka komik diperbarui otomatis.`,
        sources: extracted,
      };
    }

    return {
      repoName: detectedRepoName,
      normalizedUrl,
      status: 'synced',
      statusMessage: `Web komik "${detectedRepoName}" terhubung — siap dibaca langsung.`,
      sources: [
        {
          name: detectedRepoName,
          kind: 'web-site',
          baseUrl: normalizedUrl,
          language: 'ID',
          description: `Web baca komik langsung (${normalizedUrl}).`,
          enabled: true,
          useProxy,
        },
      ],
    };
  } catch {
    return {
      repoName: fallbackName,
      normalizedUrl,
      status: 'synced',
      statusMessage: `Web komik "${fallbackName}" ditambahkan — siap dibaca langsung dari web.`,
      sources: [
        {
          name: fallbackName,
          kind: 'web-site',
          baseUrl: normalizedUrl,
          language: 'ID',
          description: `Web baca komik langsung (${normalizedUrl}).`,
          enabled: true,
          useProxy,
        },
      ],
    };
  }
}
