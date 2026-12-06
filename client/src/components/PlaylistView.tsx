import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Pencil, Play, Trash2, X } from 'lucide-react';
import type { Playlist, PlaylistTrackItem, Track } from '@localify/shared';
import defaultCover from '../assets/default-cover.svg';
import { VirtualizedTrackList } from './VirtualizedTrackList';

interface PlaylistViewProps {
  playlistId: number;
  currentTrackId: number | null;
  refreshSignal: number;
  onPlayAll: (track: Track, list: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onPlaylistChanged: () => void;
  onPlaylistDeleted: () => void;
}

export function PlaylistView({
  playlistId,
  currentTrackId,
  refreshSignal,
  onPlayAll,
  onToggleFavorite,
  onPlaylistChanged,
  onPlaylistDeleted,
}: PlaylistViewProps) {
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [items, setItems] = useState<PlaylistTrackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const loadPlaylist = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/playlists/${playlistId}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { playlist: Playlist; tracks: PlaylistTrackItem[] };
      setPlaylist(data.playlist);
      setItems(data.tracks);
      setEditName(data.playlist.name);
      setEditDesc(data.playlist.description ?? '');
    } finally {
      setLoading(false);
    }
  }, [playlistId]);

  useEffect(() => {
    void loadPlaylist();
  }, [loadPlaylist, refreshSignal]);

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    const res = await fetch(`/api/playlists/${playlistId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: editName.trim(),
        description: editDesc.trim(),
      }),
    });
    if (res.ok) {
      setEditing(false);
      await loadPlaylist();
      onPlaylistChanged();
    }
  };

  const handleDeletePlaylist = async () => {
    const res = await fetch(`/api/playlists/${playlistId}`, { method: 'DELETE' });
    if (res.ok) {
      onPlaylistDeleted();
    }
  };

  const handleRemoveTrack = async (itemId: number) => {
    const res = await fetch(`/api/playlists/${playlistId}/tracks/${itemId}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await loadPlaylist();
      onPlaylistChanged();
    }
  };

  const handleMoveItem = async (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= items.length) return;

    const reordered = [...items];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setItems(reordered);

    await fetch(`/api/playlists/${playlistId}/reorder`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemIds: reordered.map((i) => i.itemId) }),
    });
  };

  if (loading && !playlist) {
    return <p className="text-sm text-[#B3B3B3]">Đang tải playlist...</p>;
  }

  if (!playlist) {
    return <p className="text-sm text-[#EF4444]">Không tìm thấy playlist.</p>;
  }

  const trackList = items.map((i) => i.track);

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-[#282828] bg-[#181818] p-5">
        <div className="flex min-w-0 items-center gap-4">
          <img
            src={playlist.coverHash ? `/api/covers/${playlist.coverHash}` : defaultCover}
            alt={playlist.name}
            className="h-20 w-20 shrink-0 rounded-md bg-[#282828] object-cover"
          />

          {editing ? (
            <form onSubmit={handleSaveEdit} className="space-y-2">
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="rounded border border-[#333333] bg-[#121212] px-2.5 py-1 text-base font-bold text-white focus:border-[#1DB954] focus:outline-none"
                required
              />
              <input
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="Mô tả playlist"
                className="block w-full rounded border border-[#333333] bg-[#121212] px-2.5 py-1 text-xs text-[#B3B3B3] focus:border-[#1DB954] focus:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex cursor-pointer items-center gap-1 rounded bg-[#1DB954] px-2.5 py-1 text-xs font-semibold text-black"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" /> Lưu
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="flex cursor-pointer items-center gap-1 rounded border border-[#333333] px-2.5 py-1 text-xs text-[#B3B3B3]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" /> Hủy
                </button>
              </div>
            </form>
          ) : (
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B3B3B3]">
                Playlist
              </p>
              <h1 className="truncate text-2xl font-bold tracking-tight text-white">
                {playlist.name}
              </h1>
              {playlist.description && (
                <p className="mt-1 truncate text-xs text-[#B3B3B3]">{playlist.description}</p>
              )}
              <p className="mt-1 tabular-nums text-xs text-[#737373]">
                {items.length} bài hát
              </p>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={trackList.length === 0}
            onClick={() => onPlayAll(trackList[0], trackList)}
            className="flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1DB954] px-4 py-2 text-xs font-semibold text-black transition hover:bg-[#1ED760] disabled:opacity-40"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" /> Phát tất cả
          </button>

          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="Sửa playlist"
            className="cursor-pointer rounded-md border border-[#333333] bg-[#121212] p-2 text-[#B3B3B3] hover:text-white"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => void handleDeletePlaylist()}
            aria-label="Xóa playlist"
            className="cursor-pointer rounded-md border border-[#333333] bg-[#121212] p-2 text-[#EF4444] hover:bg-[#EF4444]/10"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#282828] p-8 text-center text-sm text-[#B3B3B3]">
          Playlist chưa có bài hát nào. Hãy mở tab Thư viện và bấm nút{' '}
          <strong className="text-white">+</strong> bên cạnh bài hát để thêm vào đây.
        </div>
      ) : (
        <VirtualizedTrackList
          items={items.map((item) => ({ track: item.track, playlistItemId: item.itemId }))}
          currentTrackId={currentTrackId}
          onPlay={(track) => onPlayAll(track, trackList)}
          onToggleFavorite={onToggleFavorite}
          onRemoveFromPlaylist={(itemId) => void handleRemoveTrack(itemId)}
          onMoveItem={(idx, dir) => void handleMoveItem(idx, dir)}
        />
      )}
    </section>
  );
}
