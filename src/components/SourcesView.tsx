import { useState } from 'react';
import { FolderGit2, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { fetchAndParseRepo, normalizeRepoInputUrl } from '../sources/repoParser';
import type { ComicRepoConfig, ComicSourceConfig } from '../types/comic';

interface SourcesViewProps {
  sources: ComicSourceConfig[];
  repos: ComicRepoConfig[];
  sourceErrors: Array<{ sourceId: string; sourceName: string; message: string }>;
  isRefreshing: boolean;
  onRefresh: () => void;
  onToggleSource: (sourceId: string) => void;
  onAddSource: (source: Omit<ComicSourceConfig, 'id'>) => void;
  onRemoveSource: (sourceId: string) => void;
  onAddRepo: (
    repo: Omit<ComicRepoConfig, 'id'>,
    importedSources: Array<Omit<ComicSourceConfig, 'id'>>
  ) => void;
  onUpdateRepo: (
    repoId: string,
    patch: Partial<ComicRepoConfig>,
    importedSources?: Array<Omit<ComicSourceConfig, 'id'>>
  ) => void;
  onRemoveRepo: (repoId: string) => void;
}

export function SourcesView({
  sources,
  repos,
  sourceErrors,
  isRefreshing,
  onRefresh,
  onToggleSource,
  onAddSource,
  onRemoveSource,
  onAddRepo,
  onUpdateRepo,
  onRemoveRepo,
}: SourcesViewProps) {
  const [repoModalOpen, setRepoModalOpen] = useState(false);
  const [repoUrl, setRepoUrl] = useState('');
  const [repoName, setRepoName] = useState('');
  const [repoLoading, setRepoLoading] = useState(false);
  const [repoError, setRepoError] = useState('');
  const [syncingRepoId, setSyncingRepoId] = useState<string | null>(null);

  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [language, setLanguage] = useState('ID');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  const handleAddRepoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeRepoInputUrl(repoUrl);
    if (!normalized) {
      setRepoError('Tautan web komik atau link repo wajib diisi.');
      return;
    }
    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setRepoError('URL harus berupa alamat web yang valid.');
        return;
      }
    } catch {
      setRepoError('Format tautan web tidak valid. Contoh: https://mangadex.org');
      return;
    }

    setRepoError('');
    setRepoLoading(true);
    try {
      const parsed = await fetchAndParseRepo(normalized, repoName, true);
      onAddRepo(
        {
          name: parsed.repoName,
          url: parsed.normalizedUrl,
          useProxy: true,
          sourceCount: parsed.sources.length,
          lastSyncedAt: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          status: parsed.status,
          statusMessage: parsed.statusMessage,
        },
        parsed.sources
      );
      setRepoUrl('');
      setRepoName('');
      setRepoModalOpen(false);
    } finally {
      setRepoLoading(false);
    }
  };

  const handleSyncRepo = async (repo: ComicRepoConfig) => {
    setSyncingRepoId(repo.id);
    try {
      const parsed = await fetchAndParseRepo(repo.url, repo.name, true);
      onUpdateRepo(
        repo.id,
        {
          name: parsed.repoName,
          sourceCount: parsed.sources.length,
          lastSyncedAt: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          status: parsed.status,
          statusMessage: parsed.statusMessage,
        },
        parsed.sources.length > 0 ? parsed.sources : undefined
      );
    } finally {
      setSyncingRepoId(null);
    }
  };

  const handleAddSourceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const normalized = normalizeRepoInputUrl(baseUrl);
    if (!trimmedName || !normalized) {
      setError('Nama sumber dan tautan wajib diisi.');
      return;
    }
    try {
      new URL(normalized);
    } catch {
      setError('Format URL tidak valid.');
      return;
    }

    const isJson = /\.json(?:[?#].*)?$/i.test(normalized);
    onAddSource({
      name: trimmedName,
      baseUrl: normalized,
      kind: isJson ? 'json-feed' : 'web-site',
      language: language.trim() || 'ID',
      description:
        description.trim() ||
        (isJson ? 'Katalog JSON eksternal.' : `Ekstraktor komik dari ${trimmedName}.`),
      enabled: true,
      useProxy: true,
    });

    setName('');
    setBaseUrl('');
    setDescription('');
    setError('');
    setSourceModalOpen(false);
  };

  return (
    <section aria-label="Manajemen sumber dan repo komik">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sumber Komik</h1>
          <p className="page-subtitle">
            Tambahkan tautan situs komik atau repo JSON lewat <strong>Add Repo</strong>. Komik yang berhasil diambil otomatis digabung di Beranda &amp; Pustaka.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            id="btn-open-add-repo"
            className="btn-primary"
            onClick={() => setRepoModalOpen(true)}
          >
            <FolderGit2 size={17} />
            <span>Add Repo</span>
          </button>

          <button
            type="button"
            id="btn-open-add-source"
            className="btn-glass"
            onClick={() => setSourceModalOpen(true)}
          >
            <Plus size={16} />
            <span>Tambah Sumber</span>
          </button>

          <button
            type="button"
            id="btn-refresh-sources"
            className="btn-glass"
            onClick={onRefresh}
            aria-label="Segarkan katalog"
          >
            <RefreshCw size={16} className={isRefreshing ? 'spin' : ''} />
            <span>{isRefreshing ? 'Menyegarkan...' : 'Segarkan'}</span>
          </button>
        </div>
      </div>

      {sourceErrors.length > 0 && (
        <div className="form-error" style={{ marginBottom: 16 }}>
          {sourceErrors.map((err) => (
            <div key={err.sourceId}>
              <strong>{err.sourceName}:</strong> {err.message}
            </div>
          ))}
        </div>
      )}

      {/* Repo Section */}
      <div className="section-bar" style={{ marginTop: 4 }}>
        <h2 className="section-heading">Repositori Sumber</h2>
        <span className="section-meta">{repos.length} repo</span>
      </div>

      <div className="sources-layout" style={{ marginBottom: 28 }}>
        {repos.length === 0 ? (
          <div className="source-card glass-surface">
            <div className="source-main">
              <div className="source-avatar">RP</div>
              <div className="source-info">
                <h3 className="source-name">Belum ada repo terpasang</h3>
                <p className="source-desc">
                  Ketuk <strong>Add Repo</strong> untuk menambahkan tautan situs komik (mis. <code>mangadex.org</code>, <code>komiku.org</code>) atau link repo JSON.
                </p>
              </div>
            </div>
            <div className="source-controls">
              <button
                type="button"
                className="btn-primary btn-sm"
                onClick={() => setRepoModalOpen(true)}
              >
                <FolderGit2 size={15} />
                <span>Add Repo</span>
              </button>
            </div>
          </div>
        ) : (
          repos.map((repo) => (
            <div key={repo.id} className="source-card glass-surface">
              <div className="source-main">
                <div className="source-avatar">RP</div>
                <div className="source-info">
                  <div className="source-title-row">
                    <h3 className="source-name">{repo.name}</h3>
                    <span className="source-tag">
                      {repo.sourceCount > 1 ? `${repo.sourceCount} sumber` : 'Terpasang'}
                    </span>
                    <span className="source-tag is-muted">Sync {repo.lastSyncedAt}</span>
                  </div>
                  <p className="source-url">{repo.url}</p>
                </div>
              </div>

              <div className="source-controls">
                <button
                  type="button"
                  className="btn-glass btn-sm"
                  onClick={() => void handleSyncRepo(repo)}
                  disabled={syncingRepoId === repo.id}
                >
                  <RefreshCw
                    size={14}
                    className={syncingRepoId === repo.id ? 'spin' : ''}
                  />
                  <span>{syncingRepoId === repo.id ? 'Sync...' : 'Sync'}</span>
                </button>
                <button
                  type="button"
                  className="icon-pill-btn"
                  aria-label={`Hapus repo ${repo.name}`}
                  onClick={() => onRemoveRepo(repo.id)}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Sources Section */}
      <div className="section-bar">
        <h2 className="section-heading">Daftar Sumber Aktif</h2>
        <span className="section-meta">{sources.length} sumber</span>
      </div>

      <div className="sources-layout">
        {sources.length === 0 ? (
          <div className="empty-panel glass-surface">
            <h3>Belum ada sumber aktif</h3>
            <p>
              Tambahkan repo atau sumber komik di atas agar katalog komik langsung muncul di Beranda.
            </p>
          </div>
        ) : (
          sources.map((src) => {
            const initials = src.name
              .split(/\s+/)
              .slice(0, 2)
              .map((w) => w[0]?.toUpperCase() ?? '')
              .join('');

            return (
              <div key={src.id} className="source-card glass-surface">
                <div className="source-main">
                  <div className="source-avatar">{initials || 'KM'}</div>
                  <div className="source-info">
                    <div className="source-title-row">
                      <h3 className="source-name">{src.name}</h3>
                      <span className={`source-tag ${src.enabled ? '' : 'is-muted'}`}>
                        {src.enabled ? 'Aktif' : 'Nonaktif'}
                      </span>
                      <span className="source-tag is-muted">{src.language}</span>
                    </div>
                    <p className="source-url">{src.baseUrl}</p>
                  </div>
                </div>

                <div className="source-controls">
                  <button
                    type="button"
                    className="icon-pill-btn"
                    aria-label={`Hapus sumber ${src.name}`}
                    onClick={() => onRemoveSource(src.id)}
                  >
                    <Trash2 size={16} />
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={src.enabled}
                    aria-label={`Aktifkan atau matikan ${src.name}`}
                    className={`toggle-switch ${src.enabled ? 'is-on' : ''}`}
                    onClick={() => onToggleSource(src.id)}
                  />
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add Repo Modal */}
      {repoModalOpen && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tambah repo komik"
          onClick={() => setRepoModalOpen(false)}
        >
          <div
            className="sheet-panel glass-strong"
            style={{ maxWidth: 500 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-handle" />
            <div className="section-bar" style={{ marginBottom: 4 }}>
              <h2 className="section-heading">Add Repo Komik</h2>
              <button
                type="button"
                className="icon-pill-btn"
                aria-label="Tutup form repo"
                onClick={() => setRepoModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="page-subtitle" style={{ marginTop: 0 }}>
              Masukkan tautan situs komik atau link repo JSON. Koma hanya mengambil daftar komik &amp; babnya untuk dibaca langsung di tampilan Koma.
            </p>

            <form className="form-stack" onSubmit={(e) => void handleAddRepoSubmit(e)}>
              {repoError && <div className="form-error">{repoError}</div>}

              <div className="field-group">
                <label className="field-label" htmlFor="input-repo-url">
                  URL Sumber / Repo Komik
                </label>
                <input
                  id="input-repo-url"
                  className="text-field"
                  type="text"
                  inputMode="url"
                  placeholder="https://mangadex.org atau https://komiku.org"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-repo-name">
                  Nama (Opsional)
                </label>
                <input
                  id="input-repo-name"
                  className="text-field"
                  type="text"
                  placeholder="Otomatis dari domain"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
                <button
                  type="button"
                  className="btn-glass"
                  onClick={() => setRepoModalOpen(false)}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  id="btn-submit-repo"
                  className="btn-primary"
                  disabled={repoLoading}
                >
                  {repoLoading ? 'Menyinkronkan...' : 'Tambahkan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Single Source Modal */}
      {sourceModalOpen && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tambah sumber komik baru"
          onClick={() => setSourceModalOpen(false)}
        >
          <div
            className="sheet-panel glass-strong"
            style={{ maxWidth: 500 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-handle" />
            <div className="section-bar" style={{ marginBottom: 4 }}>
              <h2 className="section-heading">Tambah Sumber</h2>
              <button
                type="button"
                className="icon-pill-btn"
                aria-label="Tutup form"
                onClick={() => setSourceModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form className="form-stack" onSubmit={handleAddSourceSubmit}>
              {error && <div className="form-error">{error}</div>}

              <div className="field-group">
                <label className="field-label" htmlFor="input-source-name">
                  Nama Sumber
                </label>
                <input
                  id="input-source-name"
                  className="text-field"
                  type="text"
                  placeholder="Mis. MangaDex ID / Komiku"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-source-url">
                  URL Sumber / Feed JSON
                </label>
                <input
                  id="input-source-url"
                  className="text-field"
                  type="text"
                  inputMode="url"
                  placeholder="https://mangadex.org"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-source-lang">
                  Bahasa
                </label>
                <input
                  id="input-source-lang"
                  className="text-field"
                  type="text"
                  placeholder="ID / EN"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
                <button
                  type="button"
                  className="btn-glass"
                  onClick={() => setSourceModalOpen(false)}
                >
                  Batal
                </button>
                <button type="submit" id="btn-submit-source" className="btn-primary">
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
