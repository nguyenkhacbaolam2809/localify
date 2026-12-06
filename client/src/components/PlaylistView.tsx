import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, ListMusic, Pencil, Play, Trash2, X } from 'lucide-react';
import type { Playlist, PlaylistTrackItem, Track } from '@localify/shared';
import defaultCover from '../assets/default-cover.svg';
import type { ToastType } from '../hooks/useToast';
import { fetchValidated, isPlaylistDetailPayload } from '../utils/api';
import { EmptyState, TrackListSkeleton } from './EmptyState';
import { VirtualizedTrackList } from './VirtualizedTrackList';

interface PlaylistViewProps {
  playlistId: number;
  currentTrackId: number | null;
  isPlaying: boolean;
  refreshSignal: number;
  onPlayAll: (track: Track, list: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onPlaylistChanged: () => void;
  onPlaylistDeleted: () => void;
  onExploreLibrary: () => void;
  onNotify: (message: string, type?: ToastType) => void;
}

export function PlaylistView({
  playlistId,
  currentTrackId,
  isPlaying,
  refreshSignal,
  onPlayAll,
  onToggleFavorite,
  onPlaylistChanged,
  onPlaylistDeleted,
  onExploreLibrary,
  onNotify,
}: PlaylistViewProps) {
  const requestKey = `${playlistId}:${refreshSignal}`;
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [items, setItems] = useState<PlaylistTrackItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  const applyDetail = useCallback((data: { playlist: Playlist; tracks: PlaylistTrackItem[] }) => {
    setPlaylist(data.playlist);
    setItems(data.tracks);
    setEditName(data.playlist.name);
    setEditDesc(data.playlist.description ?? '');
    setLoadError(null);
  }, []);

  const reloadPlaylist = useCallback(async () => {
    try {
      const data = await fetchValidated(`/api/playlists/${playlistId}`, isPlaylistDetailPayload);
      applyDetail(data);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không tải được playlist';
      setLoadError(msg);
      onNotify(msg, 'error');
    } finally {
      setLoadedKey(requestKey);
    }
  }, [applyDetail, onNotify, playlistId, requestKey]);

  useEffect(() => {
    let active = true;
    fetchValidated(`/api/playlists/${playlistId}`, isPlaylistDetailPayload)
      .then((data) => {
        if (!active) return;
        applyDetail(data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setPlaylist(null);
        setItems([]);
        setLoadError(err instanceof Error ? err.message : 'Không tải được playlist');
      })
      .finally(() => {
        if (active) {
          setLoadedKey(requestKey);
        }
      });

    return () => {
      active = false;
    };
  }, [applyDetail, playlistId, requestKey]);

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    try {
      const res = await fetch(`/api/playlists/${playlistId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim(),
        }),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      setEditing(false);
      await reloadPlaylist();
      onPlaylistChanged();
      onNotify(`Đã cập nhật playlist "${editName.trim()}"`, 'success');
    } catch {
      onNotify('Không thể cập nhật playlist', 'error');
    }
  };

  const handleDeletePlaylist = async () => {
    try {
      const res = await fetch(`/api/playlists/${playlistId}`, { method: 'DELETE' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      onNotify(`Đã xóa playlist "${playlist?.name ?? ''}"`, 'info');
      onPlaylistDeleted();
    } catch {
      onNotify('Không thể xóa playlist', 'error');
    }
  };

  const handleRemoveTrack = useCallback(
    async (itemId: number) => {
      try {
        const res = await fetch(`/api/playlists/${playlistId}/tracks/${itemId}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        await reloadPlaylist();
        onPlaylistChanged();
        onNotify('Đã xóa bài hát khỏi playlist', 'info');
      } catch {
        onNotify('Không thể xóa bài hát khỏi playlist', 'error');
      }
    },
    [onNotify, onPlaylistChanged, playlistId, reloadPlaylist],
  );

  const handleMoveItem = useCallback(
    async (index: number, direction: 'up' | 'down') => {
      const targetIdx = direction === 'up' ? index - 1 : index + 1;
      if (targetIdx < 0 || targetIdx >= items.length) return;

      const previousItems = items;
      const reordered = [...items];
      const [moved] = reordered.splice(index, 1);
      reordered.splice(targetIdx, 0, moved);
      setItems(reordered);

      try {
        const res = await fetch(`/api/playlists/${playlistId}/reorder`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ itemIds: reordered.map((i) => i.itemId) }),
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
      } catch {
        setItems(previousItems);
        onNotify('Không thể sắp xếp lại playlist', 'error');
      }
    },
    [items, onNotify, playlistId],
  );

  const trackList = useMemo(() => items.map((i) => i.track), [items]);
  const virtualItems = useMemo(
    () => items.map((item) => ({ track: item.track, playlistItemId: item.itemId })),
    [items],
  );

  const handlePlayTrack = useCallback(
    (track: Track) => {
      onPlayAll(track, trackList);
    },
    [onPlayAll, trackList],
  );

  const handleRemoveFromPlaylist = useCallback(
    (itemId: number) => {
      void handleRemoveTrack(itemId);
    },
    [handleRemoveTrack],
  );

  const handleMoveTrack = useCallback(
    (index: number, direction: 'up' | 'down') => {
      void handleMoveItem(index, direction);
    },
    [handleMoveItem],
  );

  const loading = loadedKey !== requestKey;

  if (loading && !playlist) {
    return <TrackListSkeleton rows={5} />;
  }

  if (!playlist) {
    return (
      <p className="text-sm text-[var(--destructive)]">
        {loadError ?? 'Không tìm thấy playlist.'}
      </p>
    );
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
        <div className="flex min-w-0 items-center gap-5">
          <img
            src={playlist.coverHash ? `/api/covers/${playlist.coverHash}` : defaultCover}
            alt={playlist.name}
            className="h-20 w-20 shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-hover)] object-cover"
          />

          {editing ? (
            <form onSubmit={handleSaveEdit} className="space-y-2">
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-base font-semibold text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                required
              />
              <input
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder="Mô tả playlist"
                className="block w-full rounded border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--text-secondary)] focus:border-[var(--accent)] focus:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex cursor-pointer items-center gap-1.5 rounded bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95"
                >
                  <Check className="h-4 w-4" aria-hidden="true" /> Lưu
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="flex cursor-pointer items-center gap-1.5 rounded border border-[var(--border-subtle)] px-3 py-1.5 text-sm text-[var(--text-secondary)] transition-all duration-150 ease-out hover:text-[var(--text-primary)] active:scale-95"
                >
                  <X className="h-4 w-4" aria-hidden="true" /> Hủy
                </button>
              </div>
            </form>
          ) : (
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Playlist
              </p>
              <h1 className="truncate text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                {playlist.name}
              </h1>
              {playlist.description && (
                <p className="mt-1 truncate text-sm text-[var(--text-secondary)]">{playlist.description}</p>
              )}
              <p className="mt-1 tabular-nums text-sm text-[var(--text-muted)]">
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
            className="flex cursor-pointer items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95 disabled:opacity-40"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" /> Phát tất cả
          </button>

          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="Sửa playlist"
            className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={() => void handleDeletePlaylist()}
            aria-label="Xóa playlist"
            className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[var(--destructive)] transition-all duration-150 ease-out hover:bg-[var(--destructive)]/10 active:scale-95"
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={ListMusic}
          title="Playlist này đang trống"
          description="Hãy mở Thư viện nhạc và nhấn biểu tượng thêm (+) ở bất kỳ bài hát nào để đưa vào playlist."
          actions={
            <button
              type="button"
              onClick={onExploreLibrary}
              className="cursor-pointer rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95"
            >
              Khám phá Thư viện
            </button>
          }
        />
      ) : (
        <VirtualizedTrackList
          items={virtualItems}
          currentTrackId={currentTrackId}
          isPlaying={isPlaying}
          onPlay={handlePlayTrack}
          onToggleFavorite={onToggleFavorite}
          onRemoveFromPlaylist={handleRemoveFromPlaylist}
          onMoveItem={handleMoveTrack}
        />
      )}
    </section>
  );
}
