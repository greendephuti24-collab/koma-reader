import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  BookOpen,
  Compass,
  Home,
  Layers,
  Moon,
  Plus,
  Search,
  Sun,
  Sunset,
  X,
} from 'lucide-react';
import { ComicCard } from './components/ComicCard';
import { ComicDetailSheet } from './components/ComicDetailSheet';
import { ComicReader } from './components/ComicReader';
import { SourcesView } from './components/SourcesView';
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
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('Semua');
  const [selectedStatus, setSelectedStatus] = useState<'all' | 'ongoing' | 'completed'>('all');

  const [catalog, setCatalog] = useState<ComicItem[]>([]);
  const [sourceErrors, setSourceErrors] = useState<
    Array<{ sourceId: string; sourceName: string; message: string }>
  >([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);

  const [detailComic, setDetailComic] = useState<ComicItem | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);
  const [readerState, setReaderState] = useState<{
    comic: ComicItem;
    chapter: Chapter;
    pages: ComicPage[];
    loading: boolean;
    initialPage: number;
  } | null>(null);

  const handleSelectComic = useCallback(async (comic: ComicItem) => {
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
  }, []);

  const refreshCatalog = useCallback(async () => {
    if (sources.filter((s) => s.enabled).length === 0) {
      setCatalog([]);
      setSourceErrors([]);
      setIsLoadingCatalog(false);
      return;
    }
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
        const hay = `${comic.title} ${comic.author} ${comic.genres.join(' ')}`.toLowerCase();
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

  const hasActiveSource = sources.some((s) => s.enabled);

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
        {/* Mobile/Tablet Sticky Glass Top Bar */}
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
                      onClick={() => void handleSelectComic(continueComic)}
                    >
                      Daftar Bab
                    </button>
                  </div>
                </section>
              )}

              {/* Mixed Catalog Grid (No Source Names Shown) */}
              <div className="section-bar">
                <h2 className="section-heading">Katalog Terbaru</h2>
                <span className="section-meta">{filteredCatalog.length} judul</span>
              </div>

              {genres.length > 1 && (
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
              )}

              {sourceErrors.length > 0 && catalog.length === 0 && (
                <div className="form-error" style={{ marginBottom: 16 }}>
                  {sourceErrors.map((err) => (
                    <div key={err.sourceId}>{err.message}</div>
                  ))}
                </div>
              )}

              {isLoadingCatalog ? (
                <div className="empty-panel glass-surface">
                  <p>Mengambil komik dari sumber aktif...</p>
                </div>
              ) : !hasActiveSource ? (
                <div className="empty-panel glass-surface">
                  <h3>Belum ada sumber komik</h3>
                  <p>
                    Tambahkan tautan sumber atau repo komik di menu Sumber agar komik langsung muncul di sini.
                  </p>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ marginTop: 8 }}
                    onClick={() => setActiveTab('sources')}
                  >
                    <Plus size={17} />
                    <span>Tambah Sumber</span>
                  </button>
                </div>
              ) : filteredCatalog.length === 0 ? (
                <div className="empty-panel glass-surface">
                  <h3>Komik belum termuat</h3>
                  <p>
                    Periksa pesan di atas atau coba sumber lain di menu Sumber (misalnya <code>mangadex.org</code> yang terbuka langsung dari browser).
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
                    Saring komik berdasarkan judul, status rilis, atau genre favorit.
                  </p>
                </div>

                <div className="search-bar glass-surface">
                  <Search size={17} />
                  <input
                    id="input-search-explore"
                    className="search-input"
                    type="search"
                    placeholder="Cari komik atau pengarang..."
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
                    Komik yang Anda simpan di bookmark.
                  </p>
                </div>
                <span className="section-meta">{bookmarkedComics.length} tersimpan</span>
              </div>

              {bookmarkedComics.length === 0 ? (
                <div className="empty-panel glass-surface">
                  <h3>Pustaka masih kosong</h3>
                  <p>
                    Ketuk ikon pita pada sampul komik untuk menyimpannya ke Pustaka Pribadi.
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
            />
          )}
        </main>
      </div>

      {/* Mobile & Tablet Floating Glass Bottom Thumb-Dock */}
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
    </div>
  );
}
