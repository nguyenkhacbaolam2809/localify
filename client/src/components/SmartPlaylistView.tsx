import { useCallback, useEffect, useMemo, useState } from 'react';
import { Flame, Heart, Play, Sparkles } from 'lucide-react';
import type { SmartPlaylistKind, SmartPlaylistResponse, Track } from '@localify/shared';
import { VirtualizedTrackList } from './VirtualizedTrackList';

interface SmartPlaylistViewProps {
  kind: SmartPlaylistKind;
  currentTrackId: number | null;
  refreshSignal: number;
  onPlayAll: (track: Track, list: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToPlaylist: (track: Track) => void;
}

export function SmartPlaylistView({
  kind,
  currentTrackId,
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
    return <p className="text-sm text-[#B3B3B3]">Đang tải Smart Playlist...</p>;
  }

  if (!data) {
    return <p className="text-sm text-[#EF4444]">Không tải được Smart Playlist.</p>;
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-[#282828] bg-[#181818] p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-[#1DB954]/30 to-[#282828]">
            <Icon className="h-9 w-9 text-[#1DB954]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1DB954]">
              Smart Playlist
            </p>
            <h1 className="text-2xl font-bold tracking-tight text-white">{data.title}</h1>
            <p className="mt-1 text-xs text-[#B3B3B3]">{data.description}</p>
            <p className="mt-1 tabular-nums text-xs text-[#737373]">
              {data.tracks.length} bài hát
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={data.tracks.length === 0}
          onClick={() => onPlayAll(data.tracks[0], data.tracks)}
          className="flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1DB954] px-4 py-2 text-xs font-semibold text-black transition hover:bg-[#1ED760] disabled:opacity-40"
        >
          <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> Phát tất cả
        </button>
      </div>

      {data.tracks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#282828] p-8 text-center text-sm text-[#B3B3B3]">
          {kind === 'favorites'
            ? 'Chưa có bài hát yêu thích nào. Hãy bấm biểu tượng trái tim bên cạnh bài hát.'
            : kind === 'most-played'
              ? 'Chưa có dữ liệu lượt phát. Hãy nghe một vài bài hát để bảng xếp hạng tự cập nhật.'
              : 'Chưa có bài hát nào trong thư viện.'}
        </div>
      ) : (
        <VirtualizedTrackList
          items={items}
          currentTrackId={currentTrackId}
          onPlay={(track) => onPlayAll(track, data.tracks)}
          onToggleFavorite={onToggleFavorite}
          onAddToPlaylist={onAddToPlaylist}
        />
      )}
    </section>
  );
}
