import { useEffect } from 'react';
import { BookOpen, Bookmark, ChevronRight, Globe, X } from 'lucide-react';
import type { Chapter, ComicItem, ReadingProgress } from '../types/comic';

interface ComicDetailSheetProps {
  comic: ComicItem | null;
  isLoadingDetail?: boolean;
  isBookmarked: boolean;
  progress?: ReadingProgress;
  onClose: () => void;
  onToggleBookmark: (comic: ComicItem) => void;
  onReadChapter: (comic: ComicItem, chapter: Chapter, startPage?: number) => void;
  onOpenWebUrl?: (title: string, url: string) => void;
}

export function ComicDetailSheet({
  comic,
  isLoadingDetail = false,
  isBookmarked,
  progress,
  onClose,
  onToggleBookmark,
  onReadChapter,
  onOpenWebUrl,
}: ComicDetailSheetProps) {
  useEffect(() => {
    if (!comic) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [comic, onClose]);

  if (!comic) return null;

  const resumeChapter = progress
    ? comic.chapters.find((c) => c.id === progress.chapterId) ?? comic.chapters[0]
    : comic.chapters[comic.chapters.length - 1] ?? comic.chapters[0];

  const handlePrimaryRead = () => {
    if (resumeChapter) {
      const pageIndex =
        progress && progress.chapterId === resumeChapter.id ? progress.pageIndex : 0;
      onReadChapter(comic, resumeChapter, pageIndex);
    } else if (comic.url && onOpenWebUrl) {
      onOpenWebUrl(comic.title, comic.url);
    }
  };

  return (
    <div
      className="sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail komik ${comic.title}`}
      onClick={onClose}
    >
      <div className="sheet-panel glass-strong" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 8 }}>
          <button
            type="button"
            className="icon-pill-btn"
            aria-label="Tutup detail"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="detail-header">
          <img className="detail-cover" src={comic.cover} alt={comic.title} />
          <div>
            <h2 className="detail-title">{comic.title}</h2>
            <p className="detail-author">
              {comic.author} · {comic.sourceName}
            </p>
            <div className="genre-list">
              <span className="genre-tag">
                {comic.status === 'completed' ? 'Tamat' : 'Berlanjut'}
              </span>
              {comic.genres.map((genre) => (
                <span key={genre} className="genre-tag">
                  {genre}
                </span>
              ))}
            </div>

            <div className="detail-actions">
              <button
                type="button"
                id="btn-start-reading"
                className="btn-primary"
                onClick={handlePrimaryRead}
                disabled={!resumeChapter && !comic.url}
              >
                <BookOpen size={17} />
                <span>
                  {progress
                    ? `Lanjut Bab ${progress.chapterNumber}`
                    : resumeChapter
                      ? `Mulai Bab ${resumeChapter.number}`
                      : comic.url
                        ? 'Baca Langsung di Web'
                        : 'Belum Ada Bab'}
                </span>
              </button>

              {comic.url && onOpenWebUrl && resumeChapter && (
                <button
                  type="button"
                  className="btn-glass"
                  onClick={() => onOpenWebUrl(comic.title, comic.url!)}
                >
                  <Globe size={16} />
                  <span>Buka Web</span>
                </button>
              )}

              <button
                type="button"
                id="btn-toggle-detail-bookmark"
                className="btn-glass"
                onClick={() => onToggleBookmark(comic)}
              >
                <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} />
                <span>{isBookmarked ? 'Tersimpan' : 'Simpan'}</span>
              </button>
            </div>
          </div>
        </div>

        <p className="detail-synopsis">{comic.synopsis}</p>

        <div className="section-bar" style={{ marginBottom: 10 }}>
          <h3 className="section-heading" style={{ fontSize: 18 }}>
            Daftar Bab
          </h3>
          <span className="section-meta">{comic.chapters.length} bab tersedia</span>
        </div>

        <div className="chapter-list">
          {isLoadingDetail && comic.chapters.length === 0 ? (
            <div className="chapter-row" style={{ justifyContent: 'center', color: 'var(--text-secondary)' }}>
              Memuat daftar bab dari sumber...
            </div>
          ) : comic.chapters.length === 0 ? (
            <div className="chapter-row" style={{ justifyContent: 'center', color: 'var(--text-secondary)' }}>
              Daftar bab belum tersedia dari sumber ini.
            </div>
          ) : (
            comic.chapters.map((chapter) => {
              const isCurrent = progress?.chapterId === chapter.id;
              return (
                <button
                  key={chapter.id}
                  type="button"
                  className={`chapter-row ${isCurrent ? 'is-current' : ''}`}
                  onClick={() => onReadChapter(comic, chapter, isCurrent ? progress?.pageIndex : 0)}
                >
                  <div>
                    <div className="chapter-row-title">
                      Bab {chapter.number} — {chapter.title}
                    </div>
                    <div className="chapter-row-meta">
                      {chapter.publishedAt}
                      {chapter.pageCount > 0 ? ` · ${chapter.pageCount} halaman` : ''}
                      {isCurrent && progress
                        ? ` · Terakhir di hal. ${progress.pageIndex + 1}`
                        : ''}
                    </div>
                  </div>
                  <ChevronRight size={17} style={{ color: 'var(--text-tertiary)', flexShrink: 0 }} />
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
