import { useState } from 'react';
import { FolderGit2, Globe, Plus, RefreshCw, Trash2, X } from 'lucide-react';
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
  onOpenWebUrl: (title: string, url: string) => void;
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
  onOpenWebUrl,
}: SourcesViewProps) {
  const [repoModalOpen, setRepoModalOpen] = useState(false);
  const [repoUrl, setRepoUrl] = useState('');
  const [repoName, setRepoName] = useState('');
  const [repoUseProxy, setRepoUseProxy] = useState(true);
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
      setRepoError('Format tautan web tidak valid. Contoh: https://komiku.id');
      return;
    }

    setRepoError('');
    setRepoLoading(true);
    try {
      const parsed = await fetchAndParseRepo(normalized, repoName, repoUseProxy);
      onAddRepo(
        {
          name: parsed.repoName,
          url: parsed.normalizedUrl,
          useProxy: repoUseProxy,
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
      const parsed = await fetchAndParseRepo(
        repo.url,
        repo.name,
        repo.useProxy ?? true
      );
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
      setError('Nama sumber dan tautan web wajib diisi.');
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
        (isJson ? 'Sumber katalog JSON eksternal.' : `Web baca komik langsung (${normalized}).`),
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
    <section aria-label="Manajemen sumber dan repo web komik">
      <div className="page-header">
        <div>
          <h1 className="page-title">Sumber &amp; Web Komik</h1>
          <p className="page-subtitle">
            Tempelkan tautan web baca komik atau repo JSON lewat <strong>Add Repo</strong> — baca langsung dari webnya atau jelajahi katalognya otomatis.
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
            <span>Add Repo / Web</span>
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

      {/* Repo / Web Komik Section */}
      <div className="section-bar" style={{ marginTop: 4 }}>
        <h2 className="section-heading">Repo &amp; Web Baca Komik</h2>
        <span className="section-meta">{repos.length} terpasang</span>
      </div>

      <div className="sources-layout" style={{ marginBottom: 28 }}>
        {repos.length === 0 ? (
          <div className="source-card glass-surface">
            <div className="source-main">
              <div className="source-avatar">
                <Globe size={20} />
              </div>
              <div className="source-info">
                <h3 className="source-name">Belum ada web komik atau repo</h3>
                <p className="source-desc">
                  Ketuk <strong>Add Repo / Web</strong> lalu tempelkan tautan situs baca komik favorit Anda (mis. <code>https://komiku.id</code>) atau link repo JSON untuk langsung membacanya dari Koma.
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
                <span>Add Repo / Web</span>
              </button>
            </div>
          </div>
        ) : (
          repos.map((repo) => (
            <div key={repo.id} className="source-card glass-surface">
              <div className="source-main">
                <div className="source-avatar">
                  <Globe size={19} />
                </div>
                <div className="source-info">
                  <div className="source-title-row">
                    <h3 className="source-name">{repo.name}</h3>
                    <span
                      className={`source-tag ${repo.status === 'synced' ? '' : 'is-muted'}`}
                    >
                      {repo.sourceCount > 1 ? `${repo.sourceCount} sumber` : 'Terhubung'}
                    </span>
                    <span className="source-tag is-muted">Sync {repo.lastSyncedAt}</span>
                  </div>
                  {repo.statusMessage && (
                    <p className="source-desc">{repo.statusMessage}</p>
                  )}
                  <p className="source-url">{repo.url}</p>
                </div>
              </div>

              <div className="source-controls">
                <button
                  type="button"
                  className="btn-primary btn-sm"
                  onClick={() => onOpenWebUrl(repo.name, repo.url)}
                >
                  <Globe size={14} />
                  <span>Baca Web</span>
                </button>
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
        {sources.map((src) => {
          const initials = src.name
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0]?.toUpperCase() ?? '')
            .join('');
          const isWeb = src.baseUrl.startsWith('http');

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
                    {src.repoName && (
                      <span className="source-tag is-muted">Repo: {src.repoName}</span>
                    )}
                  </div>
                  <p className="source-desc">{src.description}</p>
                  <p className="source-url">{src.baseUrl}</p>
                </div>
              </div>

              <div className="source-controls">
                {isWeb && (
                  <button
                    type="button"
                    className="btn-glass btn-sm"
                    onClick={() => onOpenWebUrl(src.name, src.baseUrl)}
                  >
                    <Globe size={14} />
                    <span>Buka</span>
                  </button>
                )}

                {!src.builtin && (
                  <button
                    type="button"
                    className="icon-pill-btn"
                    aria-label={`Hapus sumber ${src.name}`}
                    onClick={() => onRemoveSource(src.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                )}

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
        })}
      </div>

      {/* Add Repo / Web Komik Modal */}
      {repoModalOpen && (
        <div
          className="sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Tambah repo atau tautan web baca komik"
          onClick={() => setRepoModalOpen(false)}
        >
          <div
            className="sheet-panel glass-strong"
            style={{ maxWidth: 500 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sheet-handle" />
            <div className="section-bar" style={{ marginBottom: 4 }}>
              <h2 className="section-heading">Add Repo / Web Komik</h2>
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
              Tempelkan <strong>tautan web baca komik</strong> (contoh: <code>komiku.id</code>, <code>mangadex.org</code>) atau link repo JSON (<code>index.min.json</code>). Koma akan langsung menghubungkannya agar bisa dibaca langsung &amp; menyinkronkan katalog otomatis.
            </p>

            <form className="form-stack" onSubmit={(e) => void handleAddRepoSubmit(e)}>
              {repoError && <div className="form-error">{repoError}</div>}

              <div className="field-group">
                <label className="field-label" htmlFor="input-repo-url">
                  Tautan Web Baca Komik atau Link Repo
                </label>
                <input
                  id="input-repo-url"
                  className="text-field"
                  type="text"
                  inputMode="url"
                  placeholder="https://situs-komik-anda.com atau index.min.json"
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  autoFocus
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-repo-name">
                  Nama Tampilan (Opsional)
                </label>
                <input
                  id="input-repo-name"
                  className="text-field"
                  type="text"
                  placeholder="Otomatis dari nama web / repo"
                  value={repoName}
                  onChange={(e) => setRepoName(e.target.value)}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 0',
                }}
              >
                <span style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
                  Sinkronisasi katalog komik otomatis
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={repoUseProxy}
                  className={`toggle-switch ${repoUseProxy ? 'is-on' : ''}`}
                  onClick={() => setRepoUseProxy((p) => !p)}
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
                  {repoLoading ? 'Menghubungkan...' : 'Tambahkan & Sinkronkan'}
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
              <h2 className="section-heading">Tambah Sumber Web / JSON</h2>
              <button
                type="button"
                className="icon-pill-btn"
                aria-label="Tutup form"
                onClick={() => setSourceModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>
            <p className="page-subtitle" style={{ marginTop: 0 }}>
              Tambahkan tautan web baca komik atau feed JSON tunggal.
            </p>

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
                  placeholder="Mis. Web Komik Favorit"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-source-url">
                  URL Web Komik / Feed JSON
                </label>
                <input
                  id="input-source-url"
                  className="text-field"
                  type="text"
                  inputMode="url"
                  placeholder="https://situs-komik.com"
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
                  placeholder="ID / EN / JP"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="input-source-desc">
                  Catatan Singkat (Opsional)
                </label>
                <input
                  id="input-source-desc"
                  className="text-field"
                  type="text"
                  placeholder="Web baca manga & manhwa favorit"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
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
                  Simpan Sumber
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
