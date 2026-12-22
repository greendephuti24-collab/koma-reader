import type {
  Chapter,
  ComicItem,
  ComicPage,
  ComicSourceAdapter,
  ComicSourceConfig,
} from '../types/comic';
import { createUniversalAdapter, fetchComicDetailFromUrl } from './universalAdapter';

export const DEFAULT_SOURCES: ComicSourceConfig[] = [];

export function instantiateAdapter(config: ComicSourceConfig): ComicSourceAdapter {
  return createUniversalAdapter(config);
}

export interface AggregatedCatalogResult {
  comics: ComicItem[];
  errors: Array<{ sourceId: string; sourceName: string; message: string }>;
}

export async function loadCatalogFromSources(
  sources: ComicSourceConfig[]
): Promise<AggregatedCatalogResult> {
  const activeSources = sources.filter((s) => s.enabled);
  const results = await Promise.allSettled(
    activeSources.map(async (source) => {
      const adapter = instantiateAdapter(source);
      return adapter.getCatalog();
    })
  );

  const perSourceLists: ComicItem[][] = [];
  const errors: AggregatedCatalogResult['errors'] = [];

  results.forEach((result, index) => {
    const source = activeSources[index];
    if (result.status === 'fulfilled') {
      if (result.value.length > 0) {
        perSourceLists.push(result.value);
      }
    } else {
      errors.push({
        sourceId: source.id,
        sourceName: source.name,
        message:
          result.reason instanceof Error
            ? result.reason.message
            : 'Gagal memuat katalog sumber.',
      });
    }
  });

  // Mix comics round-robin across all active sources
  const comics: ComicItem[] = [];
  const maxLen = perSourceLists.reduce((m, list) => Math.max(m, list.length), 0);
  for (let i = 0; i < maxLen; i++) {
    for (const list of perSourceLists) {
      if (i < list.length) comics.push(list[i]);
    }
  }

  return { comics, errors };
}

export async function loadComicDetail(comic: ComicItem): Promise<ComicItem> {
  return fetchComicDetailFromUrl(comic);
}

export async function loadChapterPages(
  sources: ComicSourceConfig[],
  comic: ComicItem,
  chapter: Chapter
): Promise<ComicPage[]> {
  const source = sources.find((s) => s.id === comic.sourceId);
  if (!source) return [];
  const adapter = instantiateAdapter(source);
  return adapter.getChapterPages(comic, chapter);
}
