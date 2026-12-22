import { useState } from 'react';
import {
  ArrowLeft,
  ExternalLink,
  RotateCw,
  SlidersHorizontal,
  SunMedium,
} from 'lucide-react';
import type { ReaderSettings } from '../types/comic';

interface WebComicViewerProps {
  title: string;
  initialUrl: string;
  settings: ReaderSettings;
  onUpdateSettings: (patch: Partial<ReaderSettings>) => void;
  onClose: () => void;
}

/**
 * Direct Web Comic Reader ("Baca Langsung dari Web"):
 * Lets the user read directly from any added comic website URL inside Koma
 * with Koma's eye-care brightness dimmer & warm amber blue-light filter overlay,
 * plus an instant external-tab button if a site blocks iframe embedding.
 */
export function WebComicViewer({
  title,
  initialUrl,
  settings,
  onUpdateSettings,
  onClose,
}: WebComicViewerProps) {
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [activeUrl, setActiveUrl] = useState(initialUrl);
  const [reloadKey, setReloadKey] = useState(0);
  const [eyeOpen, setEyeOpen] = useState(false);

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    let target = urlInput.trim();
    if (!target) return;
    if (!/^https?:\/\//i.test(target)) {
      target = `https://${target}`;
    }
    setUrlInput(target);
    setActiveUrl(target);
  };

  return (
    <div
      className="reader-shell"
      role="region"
      aria-label={`Baca langsung dari ${title}`}
    >
      {/* Eye-care warm blue-light overlay directly over the comic website */}
      {settings.warmth > 0 && (
        <div
          className="reader-warmth-layer"
          style={{ opacity: settings.warmth / 100 }}
        />
      )}

      {/* Top Glass Bar */}
      <header className="reader-hud-top" style={{ position: 'relative' }}>
        <button
          type="button"
          className="reader-btn"
          onClick={onClose}
          aria-label="Kembali ke dashboard"
        >
          <ArrowLeft size={17} />
          <span>Tutup</span>
        </button>

        <form
          onSubmit={handleNavigate}
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            aria-label="Alamat web komik"
            style={{
              width: '100%',
              height: 36,
              padding: '0 12px',
              borderRadius: 999,
              border: '1px solid rgba(255, 248, 236, 0.14)',
              background: 'rgba(255, 248, 236, 0.08)',
              color: '#ece7df',
              fontSize: 12.5,
              outline: 'none',
            }}
          />
        </form>

        <button
          type="button"
          className="reader-btn"
          aria-label="Muat ulang halaman web"
          onClick={() => setReloadKey((k) => k + 1)}
          title="Muat ulang"
        >
          <RotateCw size={15} />
        </button>

        <button
          type="button"
          className={`reader-btn ${eyeOpen ? 'is-active' : ''}`}
          aria-label="Pengaturan kenyamanan mata"
          onClick={() => setEyeOpen((o) => !o)}
          title="Filter ramah mata"
        >
          <SlidersHorizontal size={15} />
        </button>

        <a
          href={activeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="reader-btn"
          title="Buka penuh di browser jika situs memblokir embed"
          style={{ textDecoration: 'none' }}
        >
          <ExternalLink size={15} />
        </a>
      </header>

      {/* Subtle Helper Notice for Sites Blocking Iframe */}
      <div
        style={{
          padding: '6px 14px',
          fontSize: 12,
          color: '#a9a297',
          background: 'rgba(18, 19, 22, 0.92)',
          borderBottom: '1px solid rgba(255, 248, 236, 0.07)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <span>
          Membaca langsung dari <strong>{title}</strong> dengan filter ramah mata Koma.
        </span>
        <a
          href={activeUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            color: '#d4a062',
            textDecoration: 'none',
            fontWeight: 600,
            whiteSpace: 'nowrap',
          }}
        >
          Buka di Tab Browser ↗
        </a>
      </div>

      {/* Live Website Iframe with Brightness Control */}
      <div
        style={{
          flex: 1,
          position: 'relative',
          background: '#141517',
          filter: `brightness(${settings.brightness}%)`,
        }}
      >
        <iframe
          key={`${activeUrl}-${reloadKey}`}
          src={activeUrl}
          title={title}
          referrerPolicy="no-referrer"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          style={{
            width: '100%',
            height: '100%',
            border: 'none',
            display: 'block',
            background: '#16171a',
          }}
        />
      </div>

      {/* Eye-Care Settings Popover */}
      {eyeOpen && (
        <div
          className="reader-settings-popover"
          style={{ bottom: 'auto', top: 108 }}
          onClick={(e) => e.stopPropagation()}
        >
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
              aria-label="Kecerahan layar baca web"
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
        </div>
      )}
    </div>
  );
}
