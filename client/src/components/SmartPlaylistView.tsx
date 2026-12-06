import { useCallback, useEffect, useMemo, useState } from 'react';
import { Flame, Heart, Play, Sparkles } from 'lucide-react';
import type { SmartPlaylistKind, SmartPlaylistResponse, Track } from '@localify/shared';
import { EmptyState, TrackListSkeleton } from './EmptyState';
import { VirtualizedTrackList } from './VirtualizedTrackList';

interface SmartPlaylistViewProps {
  kind: SmartPlaylistKind;
  currentTrackId: number | null;
  isPlaying: boolean;
  refreshSignal: number;
  onPlayAll: (track: Track, list: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
}

export function SmartPlaylistView({
  kind,
  currentTrackId,
  isPlaying,
  refreshSignal,
  onPlayAll,
  onToggleFavorite,
  onAddToPlaylist,
}: SmartPlaylistViewProps) {
  const [data, setData] = useState<SmartPlaylistResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSmartPlaylist = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/smart-playlists/${kind}`);
      if (res.ok) {
        const json = (await res.json()) as SmartPlaylistResponse;
        setData(json);
      }
    } finally {
      setLoading(false);
    }
  }, [kind]);

  useEffect(() => {
    void loadSmartPlaylist();
  }, [loadSmartPlaylist, refreshSignal]);

  const items = useMemo(
    () => (data?.tracks ?? []).map((track) => ({ track })),
    [data?.tracks],
  );

  const Icon =
    kind === 'favorites' ? Heart : kind === 'most-played' ? Flame : Sparkles;

  if (loading && !data) {
    return <TrackListSkeleton rows={6} />;
  }

  if (!data) {
    return <p className="text-sm text-[var(--destructive)]">Không tải được Smart Playlist.</p>;
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div className="flex items-center gap-5">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--accent-tint)]">
            <Icon className="h-8 w-8 text-[var(--accent)]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              Smart Playlist
            </p>
            <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">{data.title}</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">{data.description}</p>
            <p className="mt-1 tabular-nums text-sm text-[var(--text-muted)]">
              {data.tracks.length} bài hát
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={data.tracks.length === 0}
          onClick={() => onPlayAll(data.tracks[0], data.tracks)}
          className="flex cursor-pointer items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95 disabled:opacity-40"
        >
          <Play className="h-4 w-4 fill-current" aria-hidden="true" /> Phát tất cả
        </button>
      </div>

      {data.tracks.length === 0 ? (
        <EmptyState
          icon={Icon}
          title={`Chưa có bài hát trong "${data.title}"`}
          description={
            kind === 'favorites'
              ? 'Hãy bấm biểu tượng trái tim bên cạnh bài hát bạn yêu thích để lưu vào đây.'
              : kind === 'most-played'
                ? 'Hãy phát một vài bài hát để bảng xếp hạng nghe nhiều tự động cập nhật.'
                : 'Hãy quét thư mục nhạc để thêm bài hát vào thư viện.'
          }
        />
      ) : (
        <VirtualizedTrackList
          items={items}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          onPlay={(track) => onPlayAll(track, data.tracks)}
          onToggleFavorite={onToggleFavorite}
          onAddToPlaylist={onAddToPlaylist}
        />
      )}
    </section>
  );
}
