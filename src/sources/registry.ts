import type {
  Chapter,
  ComicItem,
  ComicPage,
  ComicSourceAdapter,
  ComicSourceConfig,
} from '../types/comic';
import { createDemoAdapter, DEMO_SOURCE_CONFIG } from './demoAdapter';
import { createUniversalAdapter, fetchComicDetailFromUrl } from './universalAdapter';

export const DEFAULT_SOURCES: ComicSourceConfig[] = [DEMO_SOURCE_CONFIG];

export function instantiateAdapter(config: ComicSourceConfig): ComicSourceAdapter {
  switch (config.kind) {
    case 'local-demo':
      return createDemoAdapter(config);
    case 'json-feed':
    case 'custom-adapter':
    default:
      return createUniversalAdapter(config);
  }
}

export interface AggregatedCatalogResult {
  comics: ComicItem[];
  errors: Array<{ sourceId: string; sourceName: string; message: string }>;
}

export async function loadCatalogFromSources(
  sources: ComicSourceConfig[]
): Promise<AggregatedCatalogResult> {
  const activeSources = [...sources.filter((s) => s.enabled)].sort((a, b) => {
    if (Boolean(a.builtin) === Boolean(b.builtin)) return 0;
    return a.builtin ? 1 : -1;
  });
  const results = await Promise.allSettled(
    activeSources.map(async (source) => {
      const adapter = instantiateAdapter(source);
      return adapter.getCatalog();
    })
  );

  const comics: ComicItem[] = [];
  const errors: AggregatedCatalogResult['errors'] = [];

  results.forEach((result, index) => {
    const source = activeSources[index];
    if (result.status === 'fulfilled') {
      comics.push(...result.value);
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
  const source = sources.find((s) => s.id === comic.sourceId) ?? DEMO_SOURCE_CONFIG;
  const adapter = instantiateAdapter(source);
  return adapter.getChapterPages(comic, chapter);
}
