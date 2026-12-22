import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Compass,
  Globe,
  Home,
  Layers,
  Moon,
  Search,
  Sun,
  Sunset,
  X,
} from 'lucide-react';
import { ComicCard } from './components/ComicCard';
import { ComicDetailSheet } from './components/ComicDetailSheet';
import { ComicReader } from './components/ComicReader';
import { SourcesView } from './components/SourcesView';
import { WebComicViewer } from './components/WebComicViewer';
import { loadCatalogFromSources, loadChapterPages, loadComicDetail } from './sources/registry';
import { useKomaStore } from './store/useKomaStore';
import {
  getComicKey,
  type AppTheme,
  type Chapter,
  type ComicItem,
  type ComicPage,
} from './types/comic';

type NavTab = 'home' | 'explore' | 'library' | 'sources';
type LibraryFilter = 'bookmarks' | 'sources' | 'history';

const THEME_OPTIONS: Array<{ id: AppTheme; label: string; icon: typeof Moon }> = [
  { id: 'obsidian', label: 'Malam', icon: Moon },
  { id: 'sepia', label: 'Sepia', icon: Sunset },
  { id: 'daylight', label: 'Siang', icon: Sun },
];

export default function App() {
  const {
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
  } = useKomaStore();

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('bookmarks');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('Semua');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'ongoing' | 'completed'>('all');

  const [catalog, setCatalog] = useState<ComicItem[]>([]);
  const [sourceErrors, setSourceErrors] = useState<
    Array<{ sourceId: string; sourceName: string; message: string }>
  >([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(true);

  const [detailComic, setDetailComic] = useState<ComicItem | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [webViewer, setWebViewer] = useState<{ title: string; url: string } | null>(null);
  const [readerState, setReaderState] = useState<{
    comic: ComicItem;
    chapter: Chapter;
    pages: ComicPage[];
    loading: boolean;
    initialPage: number;
  } | null>(null);

  const openWebUrl = useCallback((title: string, url: string) => {
    setDetailComic(null);
    setReaderState(null);
    setWebViewer({ title, url });
  }, []);

  const activeWebSources = useMemo(
    () => sources.filter((s) => s.enabled && s.baseUrl.startsWith('http')),
    [sources]
  );

  const handleSelectComic = useCallback(
    async (comic: ComicItem) => {
      if (comic.isWebPortal && comic.url) {
        openWebUrl(comic.title, comic.url);
        return;
      }
      setDetailComic(comic);
      if (!comic.detailLoaded && comic.url) {
        setIsLoadingDetail(true);
        try {
          const hydrated = await loadComicDetail(comic);
          setDetailComic((curr) =>
            curr && curr.id === comic.id && curr.sourceId === comic.sourceId ? hydrated : curr
          );
          setCatalog((prev) =>
            prev.map((item) =>
              item.id === comic.id && item.sourceId === comic.sourceId ? hydrated : item
            )
          );
        } finally {
          setIsLoadingDetail(false);
        }
      }
    },
    [openWebUrl]
  );

  const refreshCatalog = useCallback(async () => {
    setIsLoadingCatalog(true);
    try {
      const result = await loadCatalogFromSources(sources);
      setCatalog(result.comics);
      setSourceErrors(result.errors);
    } finally {
      setIsLoadingCatalog(false);
    }
  }, [sources]);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  const genres = useMemo(() => {
    const set = new Set<string>();
    catalog.forEach((c) => c.genres.forEach((g) => set.add(g)));
    return ['Semua', ...Array.from(set)];
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((comic) => {
      if (selectedGenre !== 'Semua' && !comic.genres.includes(selectedGenre)) {
        return false;
      }
      if (selectedStatus !== 'all' && comic.status !== selectedStatus) {
        return false;
      }
      if (q) {
        const hay = `${comic.title} ${comic.author} ${comic.genres.join(' ')} ${comic.sourceName}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [catalog, searchQuery, selectedGenre, selectedStatus]);

  const bookmarkedComics = useMemo(
    () =>
      catalog.filter((c) => bookmarks.includes(getComicKey(c.sourceId, c.id))),
    [catalog, bookmarks]
  );

  const userSourceComics = useMemo(() => {
    const builtinIds = new Set(sources.filter((s) => s.builtin).map((s) => s.id));
    return catalog.filter((c) => !builtinIds.has(c.sourceId));
  }, [catalog, sources]);

  const continueEntry = historyList[0];
  const continueComic = useMemo(() => {
    if (!continueEntry) return null;
    return (
      catalog.find(
        (c) => c.sourceId === continueEntry.sourceId && c.id === continueEntry.comicId
      ) ?? null
    );
  }, [catalog, continueEntry]);

  const openChapter = useCallback(
    async (comic: ComicItem, chapter: Chapter, startPage = 0) => {
      setDetailComic(null);
      setReaderState({
        comic,
        chapter,
        pages: [],
        loading: true,
        initialPage: startPage,
      });

      const pages = await loadChapterPages(sources, comic, chapter);
      setReaderState({
        comic,
        chapter,
        pages,
        loading: false,
        initialPage: startPage,
      });
    },
    [sources]
  );

  const handlePageChange = useCallback(
    (pageIndex: number, totalPages: number) => {
      if (!readerState) return;
      const { comic, chapter } = readerState;
      const comicKey = getComicKey(comic.sourceId, comic.id);
      saveProgress({
        comicKey,
        sourceId: comic.sourceId,
        comicId: comic.id,
        title: comic.title,
        cover: comic.cover,
        chapterId: chapter.id,
        chapterNumber: chapter.number,
        chapterTitle: chapter.title,
        pageIndex,
        totalPages,
        updatedAt: new Date().toISOString(),
      });
    },
    [readerState, saveProgress]
  );

  const cycleTheme = () => {
    const order: AppTheme[] = ['obsidian', 'sepia', 'daylight'];
    const idx = order.indexOf(settings.theme);
    const next = order[(idx + 1) % order.length];
    updateSettings({ theme: next });
  };

  const ActiveThemeIcon =
    THEME_OPTIONS.find((t) => t.id === settings.theme)?.icon ?? Moon;

  const navItems: Array<{ id: NavTab; label: string; icon: typeof Home; badge?: number }> = [
    { id: 'home', label: 'Beranda', icon: Home },
    { id: 'explore', label: 'Jelajah', icon: Compass },
    { id: 'library', label: 'Pustaka', icon: BookMarked, badge: bookmarks.length },
    {
      id: 'sources',
      label: 'Sumber',
      icon: Layers,
      badge: sources.filter((s) => s.enabled).length,
    },
  ];

  return (
    <div className="app-shell">
      {/* Desktop Slim Frosted Sidebar Rail */}
      <aside className="sidebar-rail glass-surface" aria-label="Navigasi utama">
        <div className="brand-mark">
          <div className="brand-emblem" aria-hidden="true">
            K
          </div>
          <div className="brand-text">
            <span className="brand-name">Koma</span>
            <span className="brand-sub">Ruang Baca Tenang</span>
          </div>
        </div>

        <nav className="rail-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                id={`nav-desktop-${item.id}`}
                className={`rail-item ${activeTab === item.id ? 'is-active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon size={18} strokeWidth={1.9} />
                <span>{item.label}</span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="item-badge">{item.badge}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="rail-footer">
          <div className="theme-label">Kenyamanan Mata</div>
          <div className="theme-segmented" role="group" aria-label="Pilih tema nyaman mata">
            {THEME_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  id={`theme-desktop-${opt.id}`}
                  className={`theme-btn ${settings.theme === opt.id ? 'is-active' : ''}`}
                  onClick={() => updateSettings({ theme: opt.id })}
                  title={`Tema ${opt.label}`}
                >
                  <Icon size={14} />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main Content Stage */}
      <div className="main-stage">
        {/* Mobile Sticky Glass Top Bar */}
        <header className="mobile-topbar">
          <div className="mobile-brand">
            <div className="brand-emblem" style={{ width: 30, height: 30, fontSize: 16 }}>
              K
            </div>
            <span className="brand-name" style={{ fontSize: 19 }}>
              Koma
            </span>
          </div>

          <div className="mobile-actions">
            <button
              type="button"
              id="btn-mobile-search"
              className="icon-pill-btn"
              aria-label="Cari komik"
              onClick={() => setActiveTab('explore')}
            >
              <Search size={17} />
            </button>
            <button
              type="button"
              id="btn-mobile-theme"
              className="icon-pill-btn"
              aria-label="Ganti tema kenyamanan mata"
              onClick={cycleTheme}
            >
              <ActiveThemeIcon size={17} />
            </button>
          </div>
        </header>

        <main className="content-container">
          {/* ===================== HOME VIEW ===================== */}
          {activeTab === 'home' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Ruang Baca</h1>
                  <p className="page-subtitle">
                    Baca komik lebih tenang dengan tampilan kaca lembut dan warna ramah mata.
                  </p>
                </div>

                <div className="search-bar glass-surface">
                  <Search size={17} />
                  <input
                    id="input-search-home"
                    className="search-input"
                    type="search"
                    placeholder="Cari judul atau genre..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className="search-clear"
                      aria-label="Bersihkan pencarian"
                      onClick={() => setSearchQuery('')}
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              </div>

              {/* Continue Reading Glass Hero */}
              {continueEntry && continueComic && !searchQuery && (
                <section
                  className="continue-card glass-surface"
                  aria-label="Lanjutkan membaca"
                >
                  <img
                    className="continue-cover"
                    src={continueComic.cover}
                    alt={continueComic.title}
                  />

                  <div className="continue-meta">
                    <span className="continue-eyebrow">Lanjutkan Membaca</span>
                    <h2 className="continue-title">{continueComic.title}</h2>
                    <span className="continue-chapter">
                      Bab {continueEntry.chapterNumber} · {continueEntry.chapterTitle} — Hal.{' '}
                      {continueEntry.pageIndex + 1}/{continueEntry.totalPages}
                    </span>
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              ((continueEntry.pageIndex + 1) /
                                Math.max(1, continueEntry.totalPages)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div className="continue-action-wrap">
                    <button
                      type="button"
                      id="btn-continue-reading"
                      className="btn-primary"
                      onClick={() => {
                        const chapter =
                          continueComic.chapters.find(
                            (ch) => ch.id === continueEntry.chapterId
                          ) ?? continueComic.chapters[0];
                        if (chapter) {
                          void openChapter(continueComic, chapter, continueEntry.pageIndex);
                        }
                      }}
                    >
                      <BookOpen size={17} />
                      <span>Lanjut Baca</span>
                    </button>
                    <button
                      type="button"
                      className="btn-glass"
                      onClick={() => setDetailComic(continueComic)}
                    >
                      Daftar Bab
                    </button>
                  </div>
                </section>
              )}

              {/* Connected Web Comic Sites Quick-Launch Bar */}
              {activeWebSources.length > 0 && (
                <section aria-label="Web komik baca langsung" style={{ marginBottom: 24 }}>
                  <div className="section-bar" style={{ marginBottom: 10 }}>
                    <h2 className="section-heading">Web Komik Anda</h2>
                    <span className="section-meta">Ketuk untuk baca langsung</span>
                  </div>
                  <div className="chips-scroll" style={{ paddingBottom: 6 }}>
                    {activeWebSources.map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        className="btn-glass btn-sm"
                        style={{ flexShrink: 0 }}
                        onClick={() => openWebUrl(src.name, src.baseUrl)}
                      >
                        <Globe size={15} style={{ color: 'var(--accent)' }} />
                        <span>{src.name}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Genre Swipe Chips */}
              <div className="section-bar">
                <h2 className="section-heading">Katalog Terbaru</h2>
                <span className="section-meta">{filteredCatalog.length} judul</span>
              </div>

              <div className="chips-scroll" role="tablist" aria-label="Filter genre">
                {genres.map((genre) => (
                  <button
                    key={genre}
                    type="button"
                    role="tab"
                    aria-selected={selectedGenre === genre}
                    className={`chip ${selectedGenre === genre ? 'is-active' : ''}`}
                    onClick={() => setSelectedGenre(genre)}
                  >
                    {genre}
                  </button>
                ))}
              </div>

              {isLoadingCatalog ? (
                <div className="empty-panel glass-surface">
                  <p>Memuat katalog dari sumber aktif...</p>
                </div>
              ) : filteredCatalog.length === 0 ? (
                <div className="empty-panel glass-surface">
                  <h3>Tidak ada komik yang cocok</h3>
                  <p>
                    Coba ubah kata kunci pencarian, pilih genre lain, atau aktifkan sumber di tab Sumber.
                  </p>
                </div>
              ) : (
                <div className="comic-grid">
                  {filteredCatalog.map((comic) => {
                    const key = getComicKey(comic.sourceId, comic.id);
                    return (
                      <ComicCard
                        key={key}
                        comic={comic}
                        isBookmarked={bookmarks.includes(key)}
                        progress={progressMap[key]}
                        onSelect={(c) => void handleSelectComic(c)}
                        onToggleBookmark={(c) =>
                          toggleBookmark(getComicKey(c.sourceId, c.id))
                        }
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ===================== EXPLORE VIEW ===================== */}
          {activeTab === 'explore' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Jelajah Katalog</h1>
                  <p className="page-subtitle">
                    Saring komik lintas sumber berdasarkan judul, status rilis, atau genre favorit.
                  </p>
                </div>

                <div className="search-bar glass-surface">
                  <Search size={17} />
                  <input
                    id="input-search-explore"
                    className="search-input"
                    type="search"
                    placeholder="Cari komik, pengarang, sumber..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    autoFocus
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      className="search-clear"
                      aria-label="Bersihkan pencarian"
                      onClick={() => setSearchQuery('')}
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
              </div>

              <div className="chips-scroll" aria-label="Filter status">
                {(
                  [
                    { id: 'all', label: 'Semua Status' },
                    { id: 'ongoing', label: 'Berlanjut' },
                    { id: 'completed', label: 'Tamat' },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`chip ${selectedStatus === st.id ? 'is-active' : ''}`}
                    onClick={() => setSelectedStatus(st.id)}
                  >
                    {st.label}
                  </button>
                ))}
                {genres
                  .filter((g) => g !== 'Semua')
                  .map((genre) => (
                    <button
                      key={genre}
                      type="button"
                      className={`chip ${selectedGenre === genre ? 'is-active' : ''}`}
                      onClick={() =>
                        setSelectedGenre((prev) => (prev === genre ? 'Semua' : genre))
                      }
                    >
                      {genre}
                    </button>
                  ))}
              </div>

              {filteredCatalog.length === 0 ? (
                <div className="empty-panel glass-surface">
                  <h3>Hasil tidak ditemukan</h3>
                  <p>Belum ada judul yang sesuai filter saat ini.</p>
                </div>
              ) : (
                <div className="comic-grid">
                  {filteredCatalog.map((comic) => {
                    const key = getComicKey(comic.sourceId, comic.id);
                    return (
                      <ComicCard
                        key={key}
                        comic={comic}
                        isBookmarked={bookmarks.includes(key)}
                        progress={progressMap[key]}
                        onSelect={(c) => void handleSelectComic(c)}
                        onToggleBookmark={(c) =>
                          toggleBookmark(getComicKey(c.sourceId, c.id))
                        }
                      />
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ===================== LIBRARY VIEW ===================== */}
          {activeTab === 'library' && (
            <>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Pustaka Pribadi</h1>
                  <p className="page-subtitle">
                    Komik dari sumber yang Anda tambahkan, daftar simpan, dan riwayat baca.
                  </p>
                </div>

                <div className="chips-scroll" style={{ padding: 0, margin: 0 }}>
                  <button
                    type="button"
                    className={`chip ${libraryFilter === 'bookmarks' ? 'is-active' : ''}`}
                    onClick={() => setLibraryFilter('bookmarks')}
                  >
                    Tersimpan ({bookmarkedComics.length})
                  </button>
                  <button
                    type="button"
                    className={`chip ${libraryFilter === 'sources' ? 'is-active' : ''}`}
                    onClick={() => setLibraryFilter('sources')}
                  >
                    Dari Sumber ({userSourceComics.length})
                  </button>
                  <button
                    type="button"
                    className={`chip ${libraryFilter === 'history' ? 'is-active' : ''}`}
                    onClick={() => setLibraryFilter('history')}
                  >
                    Riwayat ({historyList.length})
                  </button>
                </div>
              </div>

              {/* Connected Comic Websites Always Visible in Pustaka */}
              {activeWebSources.length > 0 && (
                <section aria-label="Web komik di pustaka" style={{ marginBottom: 26 }}>
                  <div className="section-bar" style={{ marginBottom: 10 }}>
                    <h2 className="section-heading">Web Komik Tersambung</h2>
                    <span className="section-meta">{activeWebSources.length} situs aktif</span>
                  </div>
                  <div className="sources-layout">
                    {activeWebSources.map((src) => (
                      <div key={src.id} className="source-card glass-surface">
                        <div className="source-main" style={{ alignItems: 'center' }}>
                          <div className="source-avatar">
                            <Globe size={19} />
                          </div>
                          <div className="source-info">
                            <h3 className="source-name">{src.name}</h3>
                            <p className="source-url">{src.baseUrl}</p>
                          </div>
                        </div>
                        <div className="source-controls">
                          <button
                            type="button"
                            className="btn-primary btn-sm"
                            onClick={() => openWebUrl(src.name, src.baseUrl)}
                          >
                            <Globe size={14} />
                            <span>Baca Langsung</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {libraryFilter === 'bookmarks' ? (
                bookmarkedComics.length === 0 ? (
                  <div className="empty-panel glass-surface">
                    <h3>Pustaka masih kosong</h3>
                    <p>
                      Ketuk ikon pita pada sampul komik untuk menyimpannya di sini agar mudah ditemukan kembali.
                    </p>
                  </div>
                ) : (
                  <div className="comic-grid">
                    {bookmarkedComics.map((comic) => {
                      const key = getComicKey(comic.sourceId, comic.id);
                      return (
                        <ComicCard
                          key={key}
                          comic={comic}
                          isBookmarked
                          progress={progressMap[key]}
                          onSelect={(c) => void handleSelectComic(c)}
                          onToggleBookmark={(c) =>
                            toggleBookmark(getComicKey(c.sourceId, c.id))
                          }
                        />
                      );
                    })}
                  </div>
                )
              ) : libraryFilter === 'sources' ? (
                userSourceComics.length === 0 ? (
                  <div className="empty-panel glass-surface">
                    <h3>Belum ada komik dari sumber tambahan</h3>
                    <p>
                      Tambahkan tautan web baca komik atau repo JSON melalui menu Sumber, lalu katalognya akan otomatis tampil di sini.
                    </p>
                  </div>
                ) : (
                  <div className="comic-grid">
                    {userSourceComics.map((comic) => {
                      const key = getComicKey(comic.sourceId, comic.id);
                      return (
                        <ComicCard
                          key={key}
                          comic={comic}
                          isBookmarked={bookmarks.includes(key)}
                          progress={progressMap[key]}
                          onSelect={(c) => void handleSelectComic(c)}
                          onToggleBookmark={(c) =>
                            toggleBookmark(getComicKey(c.sourceId, c.id))
                          }
                        />
                      );
                    })}
                  </div>
                )
              ) : historyList.length === 0 ? (
                <div className="empty-panel glass-surface">
                  <h3>Belum ada riwayat baca</h3>
                  <p>Setiap bab yang Anda buka akan tercatat otomatis di sini.</p>
                </div>
              ) : (
                <div className="sources-layout">
                  {historyList.map((entry) => {
                    const comic = catalog.find(
                      (c) => c.sourceId === entry.sourceId && c.id === entry.comicId
                    );
                    return (
                      <div key={entry.comicKey} className="source-card glass-surface">
                        <div className="source-main" style={{ alignItems: 'center' }}>
                          <img
                            src={entry.cover}
                            alt={entry.title}
                            style={{
                              width: 52,
                              height: 74,
                              objectFit: 'cover',
                              borderRadius: 10,
                              flexShrink: 0,
                            }}
                          />
                          <div className="source-info">
                            <h2 className="source-name">{entry.title}</h2>
                            <p className="source-desc">
                              Bab {entry.chapterNumber} · {entry.chapterTitle}
                            </p>
                            <p className="source-url">
                              Halaman {entry.pageIndex + 1} dari {entry.totalPages}
                            </p>
                          </div>
                        </div>

                        {comic && (
                          <button
                            type="button"
                            className="btn-primary btn-sm"
                            onClick={() => {
                              const ch =
                                comic.chapters.find((c) => c.id === entry.chapterId) ??
                                comic.chapters[0];
                              if (ch) void openChapter(comic, ch, entry.pageIndex);
                            }}
                          >
                            Lanjut Baca
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {/* ===================== SOURCES VIEW ===================== */}
          {activeTab === 'sources' && (
            <SourcesView
              sources={sources}
              repos={repos}
              sourceErrors={sourceErrors}
              isRefreshing={isLoadingCatalog}
              onRefresh={() => void refreshCatalog()}
              onToggleSource={toggleSource}
              onAddSource={addSource}
              onRemoveSource={removeSource}
              onAddRepo={addRepo}
              onUpdateRepo={updateRepo}
              onRemoveRepo={removeRepo}
              onOpenWebUrl={openWebUrl}
            />
          )}
        </main>
      </div>

      {/* Mobile Floating Glass Bottom Thumb-Dock */}
      <div className="mobile-dock-wrap">
        <nav className="mobile-dock glass-strong" aria-label="Navigasi bawah ponsel">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                id={`nav-mobile-${item.id}`}
                className={`dock-item ${activeTab === item.id ? 'is-active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon size={20} strokeWidth={1.9} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Comic Detail Sheet */}
      <ComicDetailSheet
        comic={detailComic}
        isLoadingDetail={isLoadingDetail}
        isBookmarked={
          detailComic
            ? bookmarks.includes(getComicKey(detailComic.sourceId, detailComic.id))
            : false
        }
        progress={
          detailComic
            ? progressMap[getComicKey(detailComic.sourceId, detailComic.id)]
            : undefined
        }
        onClose={() => setDetailComic(null)}
        onToggleBookmark={(c) => toggleBookmark(getComicKey(c.sourceId, c.id))}
        onReadChapter={(comic, chapter, startPage) =>
          void openChapter(comic, chapter, startPage)
        }
        onOpenWebUrl={openWebUrl}
      />

      {/* Fullscreen Immersive Eye-Care Comic Reader */}
      {readerState && (
        <ComicReader
          comic={readerState.comic}
          chapter={readerState.chapter}
          pages={readerState.pages}
          loading={readerState.loading}
          initialPage={readerState.initialPage}
          settings={settings}
          onUpdateSettings={updateSettings}
          onPageChange={handlePageChange}
          onSelectChapter={(nextChapter) =>
            void openChapter(readerState.comic, nextChapter, 0)
          }
          onClose={() => setReaderState(null)}
        />
      )}

      {/* Direct Web Comic Reader ("Baca Langsung dari Web") */}
      {webViewer && (
        <WebComicViewer
          title={webViewer.title}
          initialUrl={webViewer.url}
          settings={settings}
          onUpdateSettings={updateSettings}
          onClose={() => setWebViewer(null)}
        />
      )}
    </div>
  );
}
