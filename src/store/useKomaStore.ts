import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_SOURCES } from '../sources/registry';
import type {
  AppTheme,
  ComicRepoConfig,
  ComicSourceConfig,
  ReaderSettings,
  ReadingProgress,
} from '../types/comic';

const STORAGE_KEYS = {
  sources: 'koma_sources_v1',
  repos: 'koma_repos_v1',
  bookmarks: 'koma_bookmarks_v1',
  progress: 'koma_progress_v1',
  settings: 'koma_settings_v1',
};

const DEFAULT_SETTINGS: ReaderSettings = {
  theme: 'obsidian',
  readingMode: 'webtoon',
  brightness: 94,
  warmth: 8,
  fitComfortable: true,
};

const INITIAL_PROGRESS: Record<string, ReadingProgress> = {
  'koma-kurasi::senja-di-gang-kyoto': {
    comicKey: 'koma-kurasi::senja-di-gang-kyoto',
    sourceId: 'koma-kurasi',
    comicId: 'senja-di-gang-kyoto',
    title: 'Senja di Gang Kyoto',
    cover: './assets/covers/senja-kyoto.jpg',
    chapterId: 'kyoto-ch-14',
    chapterNumber: 14,
    chapterTitle: 'Lentera Setelah Gerimis',
    pageIndex: 1,
    totalPages: 3,
    updatedAt: new Date().toISOString(),
  },
};

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useKomaStore() {
  const [sources, setSources] = useState<ComicSourceConfig[]>(() =>
    readStorage(STORAGE_KEYS.sources, DEFAULT_SOURCES)
  );
  const [repos, setRepos] = useState<ComicRepoConfig[]>(() =>
    readStorage(STORAGE_KEYS.repos, [])
  );
  const [bookmarks, setBookmarks] = useState<string[]>(() =>
    readStorage(STORAGE_KEYS.bookmarks, [
      'koma-kurasi::senja-di-gang-kyoto',
      'koma-kurasi::kedai-tengah-malam',
    ])
  );
  const [progressMap, setProgressMap] = useState<Record<string, ReadingProgress>>(() =>
    readStorage(STORAGE_KEYS.progress, INITIAL_PROGRESS)
  );
  const [settings, setSettings] = useState<ReaderSettings>(() =>
    readStorage(STORAGE_KEYS.settings, DEFAULT_SETTINGS)
  );

  // Sync theme to document root and mobile theme-color meta tag
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const colors: Record<AppTheme, string> = {
        obsidian: '#121315',
        sepia: '#ede6d8',
        daylight: '#f0efe9',
      };
      metaTheme.setAttribute('content', colors[settings.theme]);
    }
  }, [settings.theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.sources, JSON.stringify(sources));
    } catch {
      // Ignore storage quota errors
    }
  }, [sources]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.repos, JSON.stringify(repos));
    } catch {
      // Ignore storage quota errors
    }
  }, [repos]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.bookmarks, JSON.stringify(bookmarks));
    } catch {
      // Ignore storage quota errors
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.progress, JSON.stringify(progressMap));
    } catch {
      // Ignore storage quota errors
    }
  }, [progressMap]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  const toggleBookmark = useCallback((comicKey: string) => {
    setBookmarks((prev) =>
      prev.includes(comicKey) ? prev.filter((k) => k !== comicKey) : [comicKey, ...prev]
    );
  }, []);

  const saveProgress = useCallback((entry: ReadingProgress) => {
    setProgressMap((prev) => ({
      ...prev,
      [entry.comicKey]: entry,
    }));
  }, []);

  const updateSettings = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleSource = useCallback((sourceId: string) => {
    setSources((prev) =>
      prev.map((src) => (src.id === sourceId ? { ...src, enabled: !src.enabled } : src))
    );
  }, []);

  const addSource = useCallback((newSource: Omit<ComicSourceConfig, 'id'>) => {
    const slug = newSource.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const id = `${slug || 'sumber'}-${Date.now().toString(36)}`;
    setSources((prev) => [...prev, { ...newSource, id }]);
  }, []);

  const removeSource = useCallback((sourceId: string) => {
    setSources((prev) => prev.filter((src) => src.id !== sourceId || src.builtin));
  }, []);

  const addRepo = useCallback(
    (
      newRepo: Omit<ComicRepoConfig, 'id'>,
      importedSources: Array<Omit<ComicSourceConfig, 'id'>> = []
    ) => {
      const slug = newRepo.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      const repoId = `repo-${slug || 'komik'}-${Date.now().toString(36)}`;
      setRepos((prev) => [{ ...newRepo, id: repoId }, ...prev]);

      if (importedSources.length > 0) {
        setSources((prev) => [
          ...prev,
          ...importedSources.map((src, idx) => ({
            ...src,
            id: `${repoId}-src-${idx + 1}`,
            repoId,
            repoName: newRepo.name,
          })),
        ]);
      }
    },
    []
  );

  const updateRepo = useCallback(
    (
      repoId: string,
      patch: Partial<ComicRepoConfig>,
      importedSources?: Array<Omit<ComicSourceConfig, 'id'>>
    ) => {
      let targetName = patch.name;
      setRepos((prev) =>
        prev.map((repo) => {
          if (repo.id !== repoId) return repo;
          targetName = targetName || repo.name;
          return { ...repo, ...patch };
        })
      );

      if (importedSources) {
        setSources((prev) => [
          ...prev.filter((src) => src.repoId !== repoId),
          ...importedSources.map((src, idx) => ({
            ...src,
            id: `${repoId}-src-${idx + 1}`,
            repoId,
            repoName: targetName || 'Repo',
          })),
        ]);
      }
    },
    []
  );

  const removeRepo = useCallback((repoId: string) => {
    setRepos((prev) => prev.filter((repo) => repo.id !== repoId));
    setSources((prev) => prev.filter((src) => src.repoId !== repoId));
  }, []);

  const historyList = Object.values(progressMap).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );

  return {
    sources,
    repos,
    bookmarks,
    progressMap,
    historyList,
    settings,
    toggleBookmark,
    saveProgress,
    updateSettings,
    toggleSource,
    addSource,
    removeSource,
    addRepo,
    updateRepo,
    removeRepo,
  };
}
