import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Play,
  Search,
  X,
  Youtube,
} from 'lucide-react';
import type {
  Folder,
  Track,
  YtDownloadJob,
  YtHealthResponse,
  YtSearchResult,
} from '@localify/shared';
import defaultCover from '../assets/default-cover.svg';
import { formatTime } from '../hooks/useAudioPlayer';
import type { ToastType } from '../hooks/useToast';
import {
  isFoldersPayload,
  isYtDownloadPayload,
  isYtHealthPayload,
  isYtJobData,
  isYtSearchPayload,
  readJsonResponse,
} from '../utils/api';

interface YouTubeDownloaderProps {
  onTrackDownloaded: () => void;
  onPlayTrack: (track: Track) => void;
  onNotify: (message: string, type?: ToastType) => void;
}

export function YouTubeDownloader({
  onTrackDownloaded,
  onPlayTrack,
  onNotify,
}: YouTubeDownloaderProps) {
  const [health, setHealth] = useState<YtHealthResponse | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<YtSearchResult[]>([]);
  const [jobs, setJobs] = useState<YtDownloadJob[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const eventSourcesRef = useRef<Map<string, EventSource>>(new Map());

  const closeEventSource = useCallback((jobId: string) => {
    const es = eventSourcesRef.current.get(jobId);
    if (es) {
      es.close();
      eventSourcesRef.current.delete(jobId);
    }
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const sources = eventSourcesRef.current;

    Promise.all([fetch('/api/yt/health'), fetch('/api/folders')])
      .then(async ([hRes, fRes]) => {
        if (!active) return;
        if (hRes.ok) {
          const healthData = await readJsonResponse(hRes, isYtHealthPayload);
          if (active) setHealth(healthData);
        }
        if (fRes.ok) {
          const foldersData = await readJsonResponse(fRes, isFoldersPayload);
          if (!active) return;
          setFolders(foldersData.folders);
          if (foldersData.folders.length > 0) {
            setTargetFolderId(String(foldersData.folders[0].id));
          }
        }
      })
      .catch(() => {
        // Handled cleanly via empty state
      });

    return () => {
      active = false;
      for (const es of sources.values()) {
        es.close();
      }
      sources.clear();
    };
  }, []);

  const handleSearch = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    setSearching(true);
    setSearchError(null);

    try {
      const res = await fetch(`/api/yt/search?q=${encodeURIComponent(trimmed)}`);
      const payload = await readJsonResponse(res, isYtSearchPayload);
      setResults(payload.results);
    } catch (err: unknown) {
      setResults([]);
      setSearchError(
        err instanceof Error
          ? err.message
          : 'Không thể tìm kiếm YouTube. Kiểm tra lại kết nối mạng.',
      );
    } finally {
      setSearching(false);
    }
  };

  const upsertJob = useCallback((nextJob: YtDownloadJob) => {
    setJobs((prev) => {
      const idx = prev.findIndex((j) => j.jobId === nextJob.jobId);
      if (idx === -1) return [nextJob, ...prev];
      return prev.map((j) => (j.jobId === nextJob.jobId ? nextJob : j));
    });
  }, []);

  const handleDownload = async (item: YtSearchResult) => {
    setSearchError(null);
    try {
      const res = await fetch('/api/yt/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: item.url,
          title: item.title,
          targetFolderId: targetFolderId ? Number(targetFolderId) : undefined,
        }),
      });
      const payload = await readJsonResponse(res, isYtDownloadPayload);

      const initialJob = payload.job;
      upsertJob(initialJob);

      const es = new EventSource(`/api/yt/progress/${encodeURIComponent(initialJob.jobId)}`);
      eventSourcesRef.current.set(initialJob.jobId, es);

      const handleJobEvent = (evt: MessageEvent<string>) => {
        try {
          const parsed: unknown = JSON.parse(evt.data);
          if (!isYtJobData(parsed)) return;
          upsertJob(parsed);
          if (parsed.status === 'completed') {
            closeEventSource(parsed.jobId);
            onTrackDownloaded();
            onNotify(`Đã tải xong "${parsed.title}" vào thư viện`, 'success');
          } else if (parsed.status === 'error') {
            closeEventSource(parsed.jobId);
            onNotify(parsed.error || `Lỗi khi tải "${parsed.title}"`, 'error');
          } else if (parsed.status === 'cancelled') {
            closeEventSource(parsed.jobId);
          }
        } catch {
          // Ignore malformed event
        }
      };

      es.addEventListener('queued', handleJobEvent);
      es.addEventListener('downloading', handleJobEvent);
      es.addEventListener('processing', handleJobEvent);
      es.addEventListener('progress', handleJobEvent);
      es.addEventListener('completed', handleJobEvent);
      es.addEventListener('cancelled', handleJobEvent);
      es.addEventListener('error', (evt) => {
        if (evt instanceof MessageEvent && typeof evt.data === 'string' && evt.data) {
          handleJobEvent(evt);
        } else {
          closeEventSource(initialJob.jobId);
        }
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể bắt đầu tải MP3';
      setSearchError(msg);
      onNotify(msg, 'error');
    }
  };

  const handleCancel = async (jobId: string) => {
    closeEventSource(jobId);
    try {
      const res = await fetch(`/api/yt/download/${encodeURIComponent(jobId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      setJobs((prev) =>
        prev.map((j) => (j.jobId === jobId ? { ...j, status: 'cancelled' } : j)),
      );
    } catch {
      onNotify('Không thể hủy tiến trình tải', 'error');
    }
  };

  const statusLabel = (job: YtDownloadJob) => {
    switch (job.status) {
      case 'queued':
        return 'Đang chuẩn bị...';
      case 'downloading':
        return `Đang tải (${job.progress.toFixed(1)}%)`;
      case 'processing':
        return 'Đang chuyển đổi MP3 & nhúng ảnh bìa...';
      case 'completed':
        return 'Đã lưu vào thư viện offline';
      case 'cancelled':
        return 'Đã hủy';
      case 'error':
        return job.error || 'Tải thất bại';
    }
  };

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pr-1">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            <Youtube className="h-7 w-7 text-[var(--accent)]" aria-hidden="true" />
            <span>Tải từ YouTube</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Tìm kiếm trên YouTube và tải trực tiếp về thư viện MP3 offline (dùng yt-dlp + ffmpeg).
          </p>
        </div>

        {folders.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="yt-target-folder" className="text-sm text-[var(--text-secondary)]">
              Lưu vào:
            </label>
            <select
              id="yt-target-folder"
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] transition-colors duration-150 ease-out focus:border-[var(--accent)] focus:outline-none"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {/* Preflight Dependency Warning */}
      {health && (!health.ytDlp || !health.ffmpeg) && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-md border border-[var(--accent)]/40 bg-[var(--accent-tint)] p-4 text-sm text-[var(--text-primary)]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <div className="space-y-1 leading-relaxed">
            <p className="font-semibold">Thiếu công cụ hệ thống để tải MP3</p>
            <p className="text-[var(--text-secondary)]">
              Trạng thái: yt-dlp ({health.ytDlp ? `Sẵn sàng ${health.ytDlpVersion ?? ''}` : 'Chưa có'}) · ffmpeg (
              {health.ffmpeg ? 'Sẵn sàng' : 'Chưa cài đặt'}).
              {!health.ffmpeg &&
                ' Cần cài đặt ffmpeg trên máy chủ để trích xuất và chuyển đổi sang định dạng MP3.'}
            </p>
          </div>
        </div>
      )}

      {/* Search Bar */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập tên bài hát, nghệ sĩ hoặc từ khóa YouTube..."
            aria-label="Tìm kiếm YouTube"
            className="w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2.5 pr-4 pl-10 text-[15px] text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors duration-150 ease-out focus:border-[var(--accent)] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={searching || !query.trim() || health?.ytDlp === false}
          className="cursor-pointer rounded-md bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {searching ? 'Đang tìm...' : 'Tìm kiếm'}
        </button>
      </form>

      {searchError && (
        <div className="rounded border border-[var(--destructive)]/40 bg-[var(--destructive)]/10 px-3 py-2 text-xs text-[var(--destructive)]">
          {searchError}
        </div>
      )}

      {/* Active & Recent Download Jobs */}
      {jobs.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Tiến trình tải (<span className="tabular-nums">{jobs.length}</span>)
          </h2>
          <div className="space-y-2">
            {jobs.map((job) => {
              const isActive =
                job.status === 'queued' ||
                job.status === 'downloading' ||
                job.status === 'processing';
              const completedTrack = job.status === 'completed' ? job.track : undefined;
              return (
                <div
                  key={job.jobId}
                  className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">{job.title}</p>
                      <p
                        className={`mt-0.5 tabular-nums text-xs ${
                          job.status === 'error'
                            ? 'text-[var(--destructive)]'
                            : job.status === 'completed'
                              ? 'text-[var(--accent)]'
                              : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {statusLabel(job)}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {isActive && (
                        <button
                          type="button"
                          onClick={() => void handleCancel(job.jobId)}
                          className="flex cursor-pointer items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs text-[var(--destructive)] transition-colors duration-150 ease-out hover:bg-[var(--destructive)]/10"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" /> Hủy
                        </button>
                      )}

                      {completedTrack && (
                        <button
                          type="button"
                          onClick={() => onPlayTrack(completedTrack)}
                          className="flex cursor-pointer items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1 text-xs font-semibold text-[var(--on-accent)] transition-colors duration-150 ease-out hover:bg-[var(--accent-hover)]"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> Phát ngay
                        </button>
                      )}

                      {job.status === 'completed' && !completedTrack && (
                        <CheckCircle2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                      )}
                    </div>
                  </div>

                  {isActive && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--bg-hover)]">
                      <div
                        className="h-full bg-[var(--accent)] transition-all duration-150 ease-out"
                        style={{
                          width:
                            job.status === 'processing'
                              ? '100%'
                              : `${Math.round(job.progress)}%`,
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Search Loading Skeleton */}
      {searching && (
        <div className="space-y-2" aria-label="Đang tải kết quả">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="flex animate-pulse items-center gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
            >
              <div className="h-12 w-20 shrink-0 rounded bg-[var(--bg-hover)]" />
              <div className="flex-1 space-y-2">
                <div className="h-3.5 w-2/3 rounded bg-[var(--bg-hover)]" />
                <div className="h-3 w-1/3 rounded bg-[var(--bg-hover)]" />
              </div>
              <div className="h-7 w-20 rounded bg-[var(--bg-hover)]" />
            </div>
          ))}
        </div>
      )}

      {/* Search Results */}
      {!searching && results.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Kết quả tìm kiếm (<span className="tabular-nums">{results.length}</span>)
          </h2>
          <div className="divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            {results.map((item) => {
              const thumbSrc =
                isOnline && item.thumbnail
                  ? `/api/yt/thumbnail?url=${encodeURIComponent(item.thumbnail)}`
                  : defaultCover;
              return (
                <div
                  key={item.id}
                  className="flex items-center gap-4 px-4 py-3 transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)]"
                >
                  <img
                    src={thumbSrc}
                    alt={item.title}
                    onError={(e) => {
                      if (e.currentTarget.src !== defaultCover) {
                        e.currentTarget.src = defaultCover;
                      }
                    }}
                    className="h-14 w-24 shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold text-[var(--text-primary)]">{item.title}</p>
                    <p className="mt-0.5 truncate text-sm text-[var(--text-secondary)]">
                      {item.channel}
                      {item.duration > 0 ? (
                        <>
                          {' · '}
                          <span className="tabular-nums">{formatTime(item.duration)}</span>
                        </>
                      ) : (
                        ''
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!health?.ready}
                    onClick={() => void handleDownload(item)}
                    className="flex shrink-0 cursor-pointer items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-all duration-150 ease-out hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--on-accent)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Tải MP3</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
