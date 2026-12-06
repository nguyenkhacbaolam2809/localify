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
  ApiError,
  Folder,
  Track,
  YtDownloadJob,
  YtHealthResponse,
  YtSearchResult,
} from '@localify/shared';
import defaultCover from '../assets/default-cover.svg';
import { formatTime } from '../hooks/useAudioPlayer';

interface YouTubeDownloaderProps {
  onTrackDownloaded: () => void;
  onPlayTrack: (track: Track) => void;
}

export function YouTubeDownloader({
  onTrackDownloaded,
  onPlayTrack,
}: YouTubeDownloaderProps) {
  const [health, setHealth] = useState<YtHealthResponse | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [targetFolderId, setTargetFolderId] = useState<string>('');
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<YtSearchResult[]>([]);
  const [jobs, setJobs] = useState<YtDownloadJob[]>([]);
  const eventSourcesRef = useRef<Map<string, EventSource>>(new Map());

  const closeEventSource = useCallback((jobId: string) => {
    const es = eventSourcesRef.current.get(jobId);
    if (es) {
      es.close();
      eventSourcesRef.current.delete(jobId);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([fetch('/api/yt/health'), fetch('/api/folders')])
      .then(async ([hRes, fRes]) => {
        if (!active) return;
        if (hRes.ok) {
          setHealth((await hRes.json()) as YtHealthResponse);
        }
        if (fRes.ok) {
          const data = (await fRes.json()) as { folders: Folder[] };
          setFolders(data.folders);
          if (data.folders.length > 0) {
            setTargetFolderId(String(data.folders[0].id));
          }
        }
      })
      .catch(() => {
        // Handled cleanly via empty state
      });

    return () => {
      active = false;
      for (const es of eventSourcesRef.current.values()) {
        es.close();
      }
      eventSourcesRef.current.clear();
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
      const payload = (await res.json()) as { results: YtSearchResult[] } | ApiError;
      if (!res.ok || 'error' in payload) {
        throw new Error('error' in payload ? payload.error : `HTTP ${res.status}`);
      }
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
      const payload = (await res.json()) as { job: YtDownloadJob } | ApiError;
      if (!res.ok || 'error' in payload) {
        throw new Error('error' in payload ? payload.error : `HTTP ${res.status}`);
      }

      const initialJob = payload.job;
      upsertJob(initialJob);

      const es = new EventSource(`/api/yt/progress/${encodeURIComponent(initialJob.jobId)}`);
      eventSourcesRef.current.set(initialJob.jobId, es);

      const handleJobEvent = (evt: MessageEvent<string>) => {
        try {
          const updated = JSON.parse(evt.data) as YtDownloadJob;
          upsertJob(updated);
          if (updated.status === 'completed') {
            closeEventSource(updated.jobId);
            onTrackDownloaded();
          } else if (updated.status === 'error' || updated.status === 'cancelled') {
            closeEventSource(updated.jobId);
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
        if (evt instanceof MessageEvent && evt.data) {
          handleJobEvent(evt);
        } else {
          closeEventSource(initialJob.jobId);
        }
      });
    } catch (err: unknown) {
      setSearchError(err instanceof Error ? err.message : 'Không thể bắt đầu tải MP3');
    }
  };

  const handleCancel = async (jobId: string) => {
    closeEventSource(jobId);
    await fetch(`/api/yt/download/${encodeURIComponent(jobId)}`, { method: 'DELETE' });
    setJobs((prev) =>
      prev.map((j) => (j.jobId === jobId ? { ...j, status: 'cancelled' } : j)),
    );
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
    <section className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Youtube className="h-6 w-6 text-[#1DB954]" aria-hidden="true" />
            <span>Tải từ YouTube</span>
          </h1>
          <p className="mt-1 text-sm text-[#B3B3B3]">
            Tìm kiếm trên YouTube và tải trực tiếp về thư viện MP3 offline (dùng yt-dlp + ffmpeg).
          </p>
        </div>

        {folders.length > 0 && (
          <div className="flex items-center gap-2">
            <label htmlFor="yt-target-folder" className="text-xs text-[#B3B3B3]">
              Lưu vào:
            </label>
            <select
              id="yt-target-folder"
              value={targetFolderId}
              onChange={(e) => setTargetFolderId(e.target.value)}
              className="cursor-pointer rounded-md border border-[#333333] bg-[#181818] px-2.5 py-1.5 text-xs text-white focus:border-[#1DB954] focus:outline-none"
            >
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Preflight Dependency Warning */}
      {health && (!health.ytDlp || !health.ffmpeg) && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
          <div className="space-y-1 text-xs leading-relaxed">
            <p className="font-semibold text-amber-100">Thiếu công cụ hệ thống để tải MP3</p>
            <p>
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
            className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#B3B3B3]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập tên bài hát, nghệ sĩ hoặc từ khóa YouTube..."
            aria-label="Tìm kiếm YouTube"
            className="w-full rounded-full border border-[#333333] bg-[#181818] py-2.5 pr-4 pl-10 text-sm text-white placeholder-[#737373] focus:border-[#1DB954] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={searching || !query.trim() || health?.ytDlp === false}
          className="cursor-pointer rounded-full bg-[#1DB954] px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-[#1ED760] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {searching ? 'Đang tìm...' : 'Tìm kiếm'}
        </button>
      </form>

      {searchError && (
        <div className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-4 py-3 text-sm text-[#EF4444]">
          {searchError}
        </div>
      )}

      {/* Active & Recent Download Jobs */}
      {jobs.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#B3B3B3]">
            Tiến trình tải ({jobs.length})
          </h2>
          <div className="space-y-2">
            {jobs.map((job) => {
              const isActive =
                job.status === 'queued' ||
                job.status === 'downloading' ||
                job.status === 'processing';
              return (
                <div
                  key={job.jobId}
                  className="rounded-lg border border-[#282828] bg-[#181818] p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-white">{job.title}</p>
                      <p
                        className={`mt-0.5 text-xs ${
                          job.status === 'error'
                            ? 'text-[#EF4444]'
                            : job.status === 'completed'
                              ? 'text-[#1DB954]'
                              : 'text-[#B3B3B3]'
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
                          className="flex cursor-pointer items-center gap-1 rounded border border-[#333333] bg-[#121212] px-2.5 py-1 text-xs text-[#EF4444] hover:bg-[#EF4444]/10"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" /> Hủy
                        </button>
                      )}

                      {job.status === 'completed' && job.track && (
                        <button
                          type="button"
                          onClick={() => onPlayTrack(job.track!)}
                          className="flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1DB954] px-3 py-1 text-xs font-semibold text-black hover:bg-[#1ED760]"
                        >
                          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> Phát ngay
                        </button>
                      )}

                      {job.status === 'completed' && !job.track && (
                        <CheckCircle2 className="h-4 w-4 text-[#1DB954]" aria-hidden="true" />
                      )}
                    </div>
                  </div>

                  {isActive && (
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#282828]">
                      <div
                        className="h-full bg-[#1DB954] transition-all"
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
              className="flex animate-pulse items-center gap-3 rounded-lg border border-[#282828] bg-[#181818] p-3"
            >
              <div className="h-14 w-24 shrink-0 rounded bg-[#282828]" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/3 rounded bg-[#282828]" />
                <div className="h-3 w-1/3 rounded bg-[#282828]" />
              </div>
              <div className="h-8 w-24 rounded-full bg-[#282828]" />
            </div>
          ))}
        </div>
      )}

      {/* Search Results */}
      {!searching && results.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#B3B3B3]">
            Kết quả tìm kiếm ({results.length})
          </h2>
          <div className="divide-y divide-[#282828] rounded-lg border border-[#282828] bg-[#181818]">
            {results.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 p-3 transition hover:bg-[#282828]/60"
              >
                <img
                  src={item.thumbnail ?? defaultCover}
                  alt={item.title}
                  onError={(e) => {
                    e.currentTarget.src = defaultCover;
                  }}
                  className="h-14 w-24 shrink-0 rounded bg-[#282828] object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-0.5 truncate text-xs text-[#B3B3B3]">
                    {item.channel}
                    {item.duration > 0 ? ` · ${formatTime(item.duration)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!health?.ready}
                  onClick={() => void handleDownload(item)}
                  className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[#333333] bg-[#121212] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:border-[#1DB954] hover:bg-[#1DB954] hover:text-black disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Tải MP3</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
