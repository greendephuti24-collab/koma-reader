import { Bookmark } from 'lucide-react';
import type { ComicItem, ReadingProgress } from '../types/comic';

interface ComicCardProps {
  comic: ComicItem;
  isBookmarked: boolean;
  progress?: ReadingProgress;
  onSelect: (comic: ComicItem) => void;
  onToggleBookmark: (comic: ComicItem) => void;
}

export function ComicCard({
  comic,
  isBookmarked,
  progress,
  onSelect,
  onToggleBookmark,
}: ComicCardProps) {
  const progressPct =
    progress && progress.totalPages > 0
      ? Math.min(100, Math.round(((progress.pageIndex + 1) / progress.totalPages) * 100))
      : 0;

  return (
    <article
      className="comic-card"
      onClick={() => onSelect(comic)}
      role="button"
      tabIndex={0}
      aria-label={`Buka detail ${comic.title}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(comic);
        }
      }}
    >
      <div className="comic-cover-frame">
        <img
          className="comic-cover-img"
          src={comic.cover}
          alt={comic.title}
          loading="lazy"
        />

        <div className="cover-top-row">
          <span className="cover-pill">
            {comic.isWebPortal ? 'Web Langsung' : `Bab ${comic.latestChapterNumber}`}
          </span>
          <button
            type="button"
            className={`cover-bookmark-btn ${isBookmarked ? 'is-saved' : ''}`}
            aria-label={isBookmarked ? 'Hapus dari pustaka' : 'Simpan ke pustaka'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleBookmark(comic);
            }}
          >
            <Bookmark size={14} fill={isBookmarked ? 'currentColor' : 'none'} />
          </button>
        </div>

        {progressPct > 0 && (
          <div className="cover-progress-bar" aria-label={`Progres ${progressPct}%`}>
            <span style={{ width: `${progressPct}%` }} />
          </div>
        )}
      </div>

      <div className="comic-card-info">
        <h3 className="comic-card-title">{comic.title}</h3>
        <div className="comic-card-sub">
          <span>{comic.genres[0]}</span>
          <span>·</span>
          <span>{comic.status === 'completed' ? 'Tamat' : comic.updatedAt}</span>
        </div>
      </div>
    </article>
  );
}
