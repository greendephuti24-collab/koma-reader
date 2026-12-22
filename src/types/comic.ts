export type AppTheme = 'obsidian' | 'sepia' | 'daylight';
export type ReadingMode = 'webtoon' | 'paged';
export type ComicStatus = 'ongoing' | 'completed' | 'hiatus';
export type SourceKind = 'local-demo' | 'json-feed' | 'web-site' | 'custom-adapter';

export interface ComicPage {
  index: number;
  url: string;
  alt?: string;
}

export interface Chapter {
  id: string;
  number: number;
  title: string;
  publishedAt: string;
  pageCount: number;
  pages?: string[];
  url?: string;
}

export interface ComicItem {
  id: string;
  sourceId: string;
  sourceName: string;
  title: string;
  author: string;
  cover: string;
  status: ComicStatus;
  genres: string[];
  synopsis: string;
  updatedAt: string;
  latestChapterNumber: number;
  chapters: Chapter[];
  url?: string;
  detailLoaded?: boolean;
  isWebPortal?: boolean;
}

export interface ComicSourceConfig {
  id: string;
  name: string;
  kind: SourceKind;
  baseUrl: string;
  language: string;
  description: string;
  enabled: boolean;
  builtin?: boolean;
  useProxy?: boolean;
  repoId?: string;
  repoName?: string;
}

export interface ComicRepoConfig {
  id: string;
  name: string;
  url: string;
  useProxy?: boolean;
  sourceCount: number;
  lastSyncedAt: string;
  status: 'synced' | 'saved' | 'error';
  statusMessage?: string;
}

export interface ComicSourceAdapter {
  readonly config: ComicSourceConfig;
  getCatalog(): Promise<ComicItem[]>;
  getChapterPages(comic: ComicItem, chapter: Chapter): Promise<ComicPage[]>;
}

export interface ReadingProgress {
  comicKey: string; // `${sourceId}::${comicId}`
  sourceId: string;
  comicId: string;
  title: string;
  cover: string;
  chapterId: string;
  chapterNumber: number;
  chapterTitle: string;
  pageIndex: number;
  totalPages: number;
  updatedAt: string;
}

export interface ReaderSettings {
  theme: AppTheme;
  readingMode: ReadingMode;
  brightness: number; // 60 - 100
  warmth: number; // 0 - 38
  fitComfortable: boolean;
}

export function getComicKey(sourceId: string, comicId: string): string {
  return `${sourceId}::${comicId}`;
}
