import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FolderPlus, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import type { Folder, ScanStatus } from '@localify/shared';
import type { ToastType } from '../hooks/useToast';
import {
  extractApiError,
  fetchValidated,
  isFolderScanPayload,
  isFoldersPayload,
  isScanStatusPayload,
  readJsonResponse,
} from '../utils/api';

interface FolderManagerProps {
  onFoldersChanged?: () => void;
  onNotify?: (message: string, type?: ToastType) => void;
}

export function FolderManager({ onFoldersChanged, onNotify }: FolderManagerProps) {
  const [folders, setFolders] = useState<Folder[]>([]);
  const [folderPath, setFolderPath] = useState('');
  const [folderName, setFolderName] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [rescanningId, setRescanningId] = useState<number | null>(null);
  const [scanStatus, setScanStatus] = useState<ScanStatus | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFolders = useCallback(async () => {
    try {
      const data = await fetchValidated('/api/folders', isFoldersPayload);
      setFolders(data.folders);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách thư mục');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchValidated('/api/folders', isFoldersPayload)
      .then((data) => {
        if (active) setFolders(data.folders);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Không tải được danh sách thư mục');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const isScanning = submitting || rescanningId !== null;

  useEffect(() => {
    if (!isScanning) return;

    const timer = window.setInterval(async () => {
      try {
        const status = await fetchValidated('/api/scan/status', isScanStatusPayload);
        setScanStatus(status);
      } catch {
        // Ignore transient polling errors
      }
    }, 300);

    return () => window.clearInterval(timer);
  }, [isScanning]);

  const handleAddFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!folderPath.trim()) return;

    setSubmitting(true);
    setError(null);
    setMessage(null);

    try {
      const res = await fetch('/api/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path: folderPath.trim(),
          name: folderName.trim() || undefined,
        }),
      });
      const payload = await readJsonResponse(res, isFolderScanPayload);

      setFolderPath('');
      setFolderName('');
      const msg = `Đã quét "${payload.folder.name}": thêm ${payload.scanResult.added} bài.`;
      setMessage(msg);
      onNotify?.(msg, 'success');
      await loadFolders();
      onFoldersChanged?.();
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Thêm thư mục thất bại';
      setError(errMsg);
      onNotify?.(errMsg, 'error');
    } finally {
      setSubmitting(false);
      setScanStatus(null);
    }
  };

  const handleRescan = async (folder: Folder) => {
    setRescanningId(folder.id);
    setError(null);
    setMessage(null);

    try {
      const res = await fetch(`/api/folders/${folder.id}/scan`, { method: 'POST' });
      const payload = await readJsonResponse(res, isFolderScanPayload);

      setMessage(
        `Quét lại "${folder.name}": +${payload.scanResult.added} mới, ~${payload.scanResult.updated} cập nhật, -${payload.scanResult.removed} đã xóa.`,
      );
      await loadFolders();
      onFoldersChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Quét lại thất bại');
    } finally {
      setRescanningId(null);
      setScanStatus(null);
    }
  };

  const handleRemove = async (folder: Folder) => {
    setError(null);
    setMessage(null);

    try {
      const res = await fetch(`/api/folders/${folder.id}`, { method: 'DELETE' });
      if (!res.ok) {
        let errBody: unknown = null;
        try {
          errBody = await res.json();
        } catch {
          // Ignore non-JSON error
        }
        throw new Error(extractApiError(errBody, `HTTP ${res.status}`));
      }
      setMessage(`Đã gỡ "${folder.name}" khỏi thư viện (file gốc trên đĩa vẫn giữ nguyên).`);
      await loadFolders();
      onFoldersChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Xóa thư mục thất bại');
    }
  };

  return (
    <section className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
          Quản lý thư mục nhạc
        </h1>
        <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
          Thêm đường dẫn thư mục trên máy để quét đệ quy file MP3, FLAC, WAV, OGG, M4A. Localify chỉ đọc metadata, không chỉnh sửa file gốc.
        </p>
      </header>

      <form
        onSubmit={handleAddFolder}
        className="grid gap-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 md:grid-cols-[1fr_220px_auto]"
      >
        <div>
          <label htmlFor="folder-path" className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]">
            Đường dẫn thư mục tuyệt đối
          </label>
          <input
            id="folder-path"
            type="text"
            value={folderPath}
            onChange={(e) => setFolderPath(e.target.value)}
            placeholder="/home/user/Music"
            className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-[15px] text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors duration-150 ease-out focus:border-[var(--accent)] focus:outline-none"
            required
          />
        </div>

        <div>
          <label htmlFor="folder-name" className="mb-1.5 block text-sm font-medium text-[var(--text-secondary)]">
            Tên gợi nhớ (tuỳ chọn)
          </label>
          <input
            id="folder-name"
            type="text"
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            placeholder="Nhạc Lossless"
            className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-[15px] text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors duration-150 ease-out focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{submitting ? 'Đang quét...' : 'Thêm & Quét'}</span>
          </button>
        </div>
      </form>

      {isScanning && scanStatus?.status === 'scanning' && (
        <div className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-sm text-[var(--text-secondary)]">
          <div className="flex items-center justify-between">
            <span>
              Đang quét: <strong className="text-[var(--text-primary)]">{scanStatus.currentFile ?? '...'}</strong>
            </span>
            <span className="tabular-nums text-xs">
              {scanStatus.processedFiles} / {scanStatus.totalFiles}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-hover)]">
            <div
              className="h-full bg-[var(--accent)] transition-all duration-150 ease-out"
              style={{
                width:
                  scanStatus.totalFiles > 0
                    ? `${Math.round((scanStatus.processedFiles / scanStatus.totalFiles) * 100)}%`
                    : '0%',
              }}
            />
          </div>
        </div>
      )}

      {message && (
        <p className="rounded border border-[var(--accent)]/40 bg-[var(--accent-tint)] px-3 py-2 text-xs text-[var(--accent)]">
          {message}
        </p>
      )}

      {error && (
        <p className="rounded border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]">
          {error}
        </p>
      )}

      <div className="space-y-3">
        <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Thư mục đã thêm (<span className="tabular-nums">{folders.length}</span>)
        </h2>

        {loading ? (
          <p className="text-sm text-[var(--text-secondary)]">Đang tải...</p>
        ) : folders.length === 0 ? (
          <div className="rounded-md border border-dashed border-[var(--border-strong)] p-8 text-center text-[15px] text-[var(--text-secondary)]">
            Chưa có thư mục nhạc nào. Nhập đường dẫn ở trên để bắt đầu quét thư viện offline.
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            {folders.map((folder) => {
              const isRescanning = rescanningId === folder.id;
              return (
                <li
                  key={folder.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-[var(--text-primary)]">{folder.name}</p>
                    <p className="mt-0.5 truncate text-sm text-[var(--text-secondary)]">{folder.path}</p>
                    <p className="mt-1 tabular-nums text-xs text-[var(--text-muted)]">
                      {folder.trackCount} bài hát
                      {folder.lastScannedAt
                        ? ` · Quét lần cuối: ${new Date(folder.lastScannedAt).toLocaleString('vi-VN')}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleRescan(folder)}
                      disabled={isRescanning || submitting}
                      aria-label={`Quét lại ${folder.name}`}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${isRescanning ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Quét lại</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRemove(folder)}
                      disabled={isRescanning || submitting}
                      aria-label={`Gỡ thư mục ${folder.name}`}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--destructive)] transition-all duration-150 ease-out hover:bg-[var(--destructive)]/10 active:scale-95 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      <span>Gỡ</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
