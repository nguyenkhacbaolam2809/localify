import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { FolderPlus, Loader2, RefreshCw, Trash2 } from 'lucide-react';
import type { ApiError, Folder, ScanResult, ScanStatus } from '@localify/shared';

interface FolderManagerProps {
  onFoldersChanged?: () => void;
}

export function FolderManager({ onFoldersChanged }: FolderManagerProps) {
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
      const res = await fetch('/api/folders');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { folders: Folder[] };
      setFolders(data.folders);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Không tải được danh sách thư mục');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFolders();
  }, [loadFolders]);

  useEffect(() => {
    if (!submitting && rescanningId === null) {
      setScanStatus(null);
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const res = await fetch('/api/scan/status');
        if (res.ok) {
          const status = (await res.json()) as ScanStatus;
          setScanStatus(status);
        }
      } catch {
        // Ignore transient polling errors
      }
    }, 300);

    return () => window.clearInterval(timer);
  }, [submitting, rescanningId]);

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
      const payload = (await res.json()) as
        | { folder: Folder; scanResult: ScanResult }
        | ApiError;

      if (!res.ok || 'error' in payload) {
        throw new Error('error' in payload ? payload.error : `HTTP ${res.status}`);
      }

      setFolderPath('');
      setFolderName('');
      setMessage(
        `Đã quét "${payload.folder.name}": thêm ${payload.scanResult.added} bài.`,
      );
      await loadFolders();
      onFoldersChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Thêm thư mục thất bại');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRescan = async (folder: Folder) => {
    setRescanningId(folder.id);
    setError(null);
    setMessage(null);

    try {
      const res = await fetch(`/api/folders/${folder.id}/scan`, { method: 'POST' });
      const payload = (await res.json()) as
        | { folder: Folder; scanResult: ScanResult }
        | ApiError;

      if (!res.ok || 'error' in payload) {
        throw new Error('error' in payload ? payload.error : `HTTP ${res.status}`);
      }

      setMessage(
        `Quét lại "${folder.name}": +${payload.scanResult.added} mới, ~${payload.scanResult.updated} cập nhật, -${payload.scanResult.removed} đã xóa.`,
      );
      await loadFolders();
      onFoldersChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Quét lại thất bại');
    } finally {
      setRescanningId(null);
    }
  };

  const handleRemove = async (folder: Folder) => {
    setError(null);
    setMessage(null);

    try {
      const res = await fetch(`/api/folders/${folder.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const errBody = (await res.json()) as ApiError;
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      setMessage(`Đã gỡ "${folder.name}" khỏi thư viện (file gốc trên đĩa vẫn giữ nguyên).`);
      await loadFolders();
      onFoldersChanged?.();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Xóa thư mục thất bại');
    }
  };

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Quản lý thư mục nhạc</h1>
        <p className="mt-1 text-sm text-[#B3B3B3]">
          Thêm đường dẫn thư mục trên máy để quét đệ quy file MP3, FLAC, WAV, OGG, M4A. Localify chỉ đọc metadata, không chỉnh sửa file gốc.
        </p>
      </div>

      <form
        onSubmit={handleAddFolder}
        className="grid gap-3 rounded-lg border border-[#282828] bg-[#181818] p-4 md:grid-cols-[1fr_200px_auto]"
      >
        <div>
          <label htmlFor="folder-path" className="mb-1 block text-xs font-medium text-[#B3B3B3]">
            Đường dẫn thư mục tuyệt đối
          </label>
          <input
            id="folder-path"
            type="text"
            value={folderPath}
            onChange={(e) => setFolderPath(e.target.value)}
            placeholder="/home/user/Music"
            className="w-full rounded-md border border-[#333333] bg-[#121212] px-3 py-2 text-sm text-white placeholder-[#737373] focus:border-[#1DB954] focus:outline-none"
            required
          />
        </div>

        <div>
          <label htmlFor="folder-name" className="mb-1 block text-xs font-medium text-[#B3B3B3]">
            Tên gợi nhớ (tuỳ chọn)
          </label>
          <input
            id="folder-name"
            type="text"
            value={folderName}
            onChange={(e) => setFolderName(e.target.value)}
            placeholder="Nhạc Lossless"
            className="w-full rounded-md border border-[#333333] bg-[#121212] px-3 py-2 text-sm text-white placeholder-[#737373] focus:border-[#1DB954] focus:outline-none"
          />
        </div>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={submitting}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-[#1DB954] px-4 py-2 text-sm font-semibold text-black transition hover:bg-[#1ED760] disabled:cursor-not-allowed disabled:opacity-60"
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

      {scanStatus?.status === 'scanning' && (
        <div className="rounded-lg border border-[#282828] bg-[#181818] p-3 text-sm text-[#B3B3B3]">
          <div className="flex items-center justify-between">
            <span>
              Đang quét: <strong className="text-white">{scanStatus.currentFile ?? '...'}</strong>
            </span>
            <span className="tabular-nums text-xs">
              {scanStatus.processedFiles} / {scanStatus.totalFiles}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#282828]">
            <div
              className="h-full bg-[#1DB954] transition-all"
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
        <p className="rounded-md border border-[#1DB954]/40 bg-[#1DB954]/10 px-3 py-2 text-sm text-[#1ED760]">
          {message}
        </p>
      )}

      {error && (
        <p className="rounded-md border border-[#EF4444]/40 bg-[#EF4444]/10 px-3 py-2 text-sm text-[#EF4444]">
          {error}
        </p>
      )}

      <div className="space-y-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#B3B3B3]">
          Thư mục đã thêm ({folders.length})
        </h2>

        {loading ? (
          <p className="text-sm text-[#B3B3B3]">Đang tải...</p>
        ) : folders.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#282828] p-6 text-center text-sm text-[#B3B3B3]">
            Chưa có thư mục nhạc nào. Nhập đường dẫn ở trên để bắt đầu quét thư viện offline.
          </div>
        ) : (
          <ul className="divide-y divide-[#282828] rounded-lg border border-[#282828] bg-[#181818]">
            {folders.map((folder) => {
              const isRescanning = rescanningId === folder.id;
              return (
                <li
                  key={folder.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{folder.name}</p>
                    <p className="truncate text-xs text-[#B3B3B3]">{folder.path}</p>
                    <p className="mt-1 tabular-nums text-xs text-[#737373]">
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
                      className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[#333333] bg-[#121212] px-3 py-1.5 text-xs font-medium text-white transition hover:bg-[#282828] disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isRescanning ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>Quét lại</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleRemove(folder)}
                      disabled={isRescanning || submitting}
                      aria-label={`Gỡ thư mục ${folder.name}`}
                      className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[#333333] bg-[#121212] px-3 py-1.5 text-xs font-medium text-[#EF4444] transition hover:bg-[#EF4444]/10 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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
