import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Columns2,
  ScrollText,
  SlidersHorizontal,
  SunMedium,
} from 'lucide-react';
import type {
  Chapter,
  ComicItem,
  ComicPage,
  ReaderSettings,
} from '../types/comic';

interface ComicReaderProps {
  comic: ComicItem;
  chapter: Chapter;
  pages: ComicPage[];
  loading: boolean;
  initialPage: number;
  settings: ReaderSettings;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onPageChange: (pageIndex: number, totalPages: number) => void;
  onSelectChapter: (chapter: Chapter) => void;
  onClose: () => void;
}

export function ComicReader({
  comic,
  chapter,
  pages,
  loading,
  initialPage,
  settings,
  onUpdateSettings,
  onPageChange,
  onSelectChapter,
  onClose,
}: ComicReaderProps) {
  const [hudVisible, setHudVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pageNodeRefs = useRef<Array<HTMLImageElement | null>>([]);
  const touchStartX = useRef<number | null>(null);

  // Chapters are ordered newest-first in catalog, so next chapter is index - 1
  const chapterIdx = comic.chapters.findIndex((c) => c.id === chapter.id);
  const nextChapter = chapterIdx > 0 ? comic.chapters[chapterIdx - 1] : null;
  const prevChapter =
    chapterIdx >= 0 && chapterIdx < comic.chapters.length - 1
      ? comic.chapters[chapterIdx + 1]
      : null;

  useEffect(() => {
    const safePage = Math.max(0, Math.min(initialPage, Math.max(pages.length - 1, 0)));
    setCurrentPage(safePage);
    if (settings.readingMode === 'webtoon' && scrollRef.current) {
      if (safePage === 0) {
        scrollRef.current.scrollTo({ top: 0 });
      } else {
        requestAnimationFrame(() => {
          pageNodeRefs.current[safePage]?.scrollIntoView({ behavior: 'auto' });
        });
      }
    }
  }, [chapter.id, initialPage, pages.length, settings.readingMode]);

  useEffect(() => {
    if (pages.length > 0) {
      onPageChange(currentPage, pages.length);
    }
  }, [currentPage, pages.length, onPageChange]);

  const goToPage = useCallback(
    (targetIdx: number) => {
      if (pages.length === 0) return;
      const clamped = Math.max(0, Math.min(targetIdx, pages.length - 1));
      setCurrentPage(clamped);
      if (settings.readingMode === 'webtoon') {
        pageNodeRefs.current[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [pages.length, settings.readingMode]
  );

  // Keyboard navigation (Escape, Left, Right)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
        } else {
          onClose();
        }
      } else if (settings.readingMode === 'paged') {
        if (e.key === 'ArrowRight') goToPage(currentPage + 1);
        if (e.key === 'ArrowLeft') goToPage(currentPage - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentPage, goToPage, onClose, settings.readingMode, settingsOpen]);

  // Track visible page in webtoon vertical scroll mode
  const handleScroll = () => {
    if (settings.readingMode !== 'webtoon' || !scrollRef.current) return;
    const containerRect = scrollRef.current.getBoundingClientRect();
    const midY = containerRect.top + containerRect.height * 0.42;

    let closest = 0;
    let closestDist = Infinity;
    pageNodeRefs.current.forEach((img, idx) => {
      if (!img) return;
      const rect = img.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      const dist = Math.abs(center - midY);
      if (dist < closestDist) {
        closestDist = dist;
        closest = idx;
      }
    });
    if (closest !== currentPage) {
      setCurrentPage(closest);
    }
  };

  const toggleHud = () => {
    if (settingsOpen) {
      setSettingsOpen(false);
      return;
    }
    setHudVisible((v) => !v);
  };

  const pageFilterStyle = {
    filter: `brightness(${settings.brightness}%)`,
  };

  return (
    <div className="reader-shell" role="region" aria-label={`Pembaca komik ${comic.title}`}>
      {/* Eye-care warm blue-light shield */}
      {settings.warmth > 0 && (
        <div
          className="reader-warmth-layer"
          style={{ opacity: settings.warmth / 100 }}
        />
      )}

      {/* Top Glass HUD */}
      <header className={`reader-hud-top ${hudVisible ? '' : 'is-hidden'}`}>
        <button
          type="button"
          id="btn-reader-back"
          className="reader-btn"
          aria-label="Kembali ke dashboard"
          onClick={onClose}
        >
          <ArrowLeft size={17} />
          <span>Tutup</span>
        </button>

        <div className="reader-title-block">
          <p className="reader-comic-title">{comic.title}</p>
          <div className="reader-chapter-sub">
            Bab {chapter.number} · {chapter.title}
          </div>
        </div>

        <button
          type="button"
          id="btn-reader-settings"
          className={`reader-btn ${settingsOpen ? 'is-active' : ''}`}
          aria-label="Pengaturan kenyamanan mata"
          onClick={() => setSettingsOpen((o) => !o)}
        >
          <SlidersHorizontal size={16} />
        </button>
      </header>

      {/* Main Comic Canvas */}
      {loading ? (
        <div
          style={{
            flex: 1,
            display: 'grid',
            placeItems: 'center',
            color: '#a19b92',
          }}
        >
          Memuat halaman komik...
        </div>
      ) : pages.length === 0 ? (
        <div
          style={{
            flex: 1,
            display: 'grid',
            placeItems: 'center',
            color: '#a19b92',
            padding: 24,
            textAlign: 'center',
          }}
        >
          Belum ada halaman pada bab ini.
        </div>
      ) : settings.readingMode === 'webtoon' ? (
        <div
          ref={scrollRef}
          className="reader-scroll-stage"
          onScroll={handleScroll}
          onClick={toggleHud}
        >
          <div
            className={`reader-pages-column ${settings.fitComfortable ? 'is-fit' : ''}`}
            style={pageFilterStyle}
          >
            {pages.map((page, idx) => (
              <img
                key={page.url + idx}
                ref={(el) => {
                  pageNodeRefs.current[idx] = el;
                }}
                className="reader-page-img"
                src={page.url}
                alt={page.alt || `Halaman ${idx + 1}`}
                loading={idx === 0 ? 'eager' : 'lazy'}
              />
            ))}

            <div
              className="reader-end-card"
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ fontSize: 12, color: '#d4a062', fontWeight: 600 }}>
                AKHIR BAB {chapter.number}
              </div>
              <div style={{ fontFamily: 'var(--font-serif)', fontSize: 20 }}>
                {chapter.title}
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                {prevChapter && (
                  <button
                    type="button"
                    className="reader-btn"
                    onClick={() => onSelectChapter(prevChapter)}
                  >
                    <ChevronLeft size={16} />
                    Bab {prevChapter.number}
                  </button>
                )}
                {nextChapter ? (
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={() => onSelectChapter(nextChapter)}
                  >
                    Lanjut Bab {nextChapter.number}
                    <ChevronRight size={16} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={onClose}
                  >
                    Kembali ke Dashboard
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="reader-paged-stage"
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
            const delta = endX - touchStartX.current;
            touchStartX.current = null;
            if (Math.abs(delta) > 48) {
              if (delta < 0) goToPage(currentPage + 1);
              else goToPage(currentPage - 1);
            }
          }}
        >
          <div
            className="tap-zone tap-zone-left"
            onClick={() => goToPage(currentPage - 1)}
            aria-label="Halaman sebelumnya"
          />
          <div
            className="tap-zone tap-zone-center"
            onClick={toggleHud}
            aria-label="Tampilkan atau sembunyikan menu baca"
          />
          <div
            className="tap-zone tap-zone-right"
            onClick={() => goToPage(currentPage + 1)}
            aria-label="Halaman berikutnya"
          />
          <img
            className="reader-paged-img"
            src={pages[currentPage]?.url}
            alt={pages[currentPage]?.alt || `Halaman ${currentPage + 1}`}
            style={pageFilterStyle}
          />
        </div>
      )}

      {/* Eye-Care & Layout Settings Popover */}
      {settingsOpen && (
        <div
          className="reader-settings-popover"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="setting-row">
            <div className="setting-header">
              <span>Mode Baca</span>
            </div>
            <div className="mode-pills">
              <button
                type="button"
                className={`reader-btn ${settings.readingMode === 'webtoon' ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ readingMode: 'webtoon' })}
              >
                <ScrollText size={15} />
                Gulir Vertikal
              </button>
              <button
                type="button"
                className={`reader-btn ${settings.readingMode === 'paged' ? 'is-active' : ''}`}
                onClick={() => onUpdateSettings({ readingMode: 'paged' })}
              >
                <Columns2 size={15} />
                Per Halaman
              </button>
            </div>
          </div>

          <div className="setting-row">
            <div className="setting-header">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <SunMedium size={15} /> Kecerahan Layar
              </span>
              <span>{settings.brightness}%</span>
            </div>
            <input
              type="range"
              min={60}
              max={100}
              value={settings.brightness}
              className="range-slider"
              aria-label="Kecerahan layar baca"
              onChange={(e) => onUpdateSettings({ brightness: Number(e.target.value) })}
            />
          </div>

          <div className="setting-row">
            <div className="setting-header">
              <span>Filter Hangat (Ramah Mata)</span>
              <span>{settings.warmth}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={38}
              value={settings.warmth}
              className="range-slider"
              aria-label="Filter hangat ramah mata"
              onChange={(e) => onUpdateSettings({ warmth: Number(e.target.value) })}
            />
          </div>

          {settings.readingMode === 'webtoon' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingTop: 4,
              }}
            >
              <span style={{ fontSize: 13, color: '#cfc9bf' }}>
                Margin nyaman (tidak terlalu melebar)
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={settings.fitComfortable}
                className={`toggle-switch ${settings.fitComfortable ? 'is-on' : ''}`}
                onClick={() =>
                  onUpdateSettings({ fitComfortable: !settings.fitComfortable })
                }
              />
            </div>
          )}
        </div>
      )}

      {/* Bottom Floating Glass HUD */}
      <footer className={`reader-hud-bottom ${hudVisible ? '' : 'is-hidden'}`}>
        <div className="reader-scrubber-row">
          <span className="reader-page-counter">
            {pages.length > 0 ? `${currentPage + 1}/${pages.length}` : '0/0'}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, pages.length - 1)}
            value={currentPage}
            className="range-slider"
            aria-label="Pindah halaman"
            onChange={(e) => goToPage(Number(e.target.value))}
          />
        </div>

        <div className="reader-nav-row">
          <button
            type="button"
            className="reader-btn"
            disabled={!prevChapter}
            onClick={() => prevChapter && onSelectChapter(prevChapter)}
          >
            <ChevronLeft size={16} />
            <span>Bab Sblm</span>
          </button>

          <button
            type="button"
            className="reader-btn"
            onClick={() =>
              onUpdateSettings({
                readingMode: settings.readingMode === 'webtoon' ? 'paged' : 'webtoon',
              })
            }
          >
            {settings.readingMode === 'webtoon' ? (
              <>
                <ScrollText size={15} />
                <span>Vertikal</span>
              </>
            ) : (
              <>
                <Columns2 size={15} />
                <span>Halaman</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="reader-btn"
            disabled={!nextChapter}
            onClick={() => nextChapter && onSelectChapter(nextChapter)}
          >
            <span>Bab Lanjut</span>
            <ChevronRight size={16} />
          </button>
        </div>
      </footer>
    </div>
  );
}
