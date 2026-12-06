import { memo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, Heart, ListPlus, Pause, Play, Trash2 } from 'lucide-react';
import type { Track } from '@localify/shared';
import defaultCover from '../assets/default-cover.svg';
import { formatTime } from '../hooks/useAudioPlayer';

export interface VirtualTrackRow {
  track: Track;
  playlistItemId?: number;
}

interface VirtualizedTrackListProps {
  items: VirtualTrackRow[];
  currentTrackId: number | null;
  isPlaying?: boolean;
  onPlay: (track: Track) => void;
  onToggleFavorite?: (track: Track) => void;
  onAddToPlaylist?: (track: Track) => void;
  onRemoveFromPlaylist?: (itemId: number) => void;
  onMoveItem?: (index: number, direction: 'up' | 'down') => void;
}

const ROW_HEIGHT = 60;

export const VirtualizedTrackList = memo(function VirtualizedTrackList({
  items,
  currentTrackId,
  isPlaying = false,
  onPlay,
  onToggleFavorite,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  onMoveItem,
}: VirtualizedTrackListProps) {
  const parentRef = useRef<HTMLDivElement | null>(null);

  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 10,
  });

  if (items.length === 0) {
    return null;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
      <div className="flex items-center gap-4 border-b border-[var(--border-subtle)] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
        <span className="w-9 text-center">#</span>
        <span className="min-w-0 flex-1">Tiêu đề</span>
        <span className="hidden w-52 lg:block">Album</span>
        <span className="w-16 text-right">Thời lượng</span>
        <span className="w-24 text-right">Thao tác</span>
      </div>

      <div ref={parentRef} className="min-h-0 flex-1 overflow-y-auto">
        <div
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            width: '100%',
            position: 'relative',
          }}
        >
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const item = items[virtualRow.index];
            const { track, playlistItemId } = item;
            const isCurrent = currentTrackId === track.id;

            return (
              <div
                key={playlistItemId ?? track.id}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: `${virtualRow.size}px`,
                  transform: `translateY(${virtualRow.start}px)`,
                }}
                className={`group flex items-center gap-4 border-b border-[var(--border-subtle)] px-4 transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] ${
                  isCurrent ? 'bg-[var(--bg-active)]' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPlay(track)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 text-left"
                >
                  {/* Track index / Equalizer bars / Hover Play */}
                  <div className="relative flex h-6 w-9 shrink-0 items-center justify-center">
                    {isCurrent ? (
                      <>
                        <div
                          className="flex h-3.5 items-end gap-0.5 group-hover:opacity-0"
                          aria-hidden="true"
                        >
                          <span
                            className={`w-0.5 rounded-full bg-[var(--accent)] ${
                              isPlaying ? 'eq-bar h-3.5' : 'eq-bar-paused h-3.5'
                            }`}
                          />
                          <span
                            className={`w-0.5 rounded-full bg-[var(--accent)] ${
                              isPlaying ? 'eq-bar eq-bar-2 h-3.5' : 'eq-bar-paused h-3.5'
                            }`}
                          />
                          <span
                            className={`w-0.5 rounded-full bg-[var(--accent)] ${
                              isPlaying ? 'eq-bar eq-bar-3 h-3.5' : 'eq-bar-paused h-3.5'
                            }`}
                          />
                        </div>
                        <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                          {isPlaying ? (
                            <Pause className="h-4 w-4 fill-current text-[var(--accent)]" aria-hidden="true" />
                          ) : (
                            <Play className="h-4 w-4 fill-current text-[var(--accent)]" aria-hidden="true" />
                          )}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="tabular-nums text-sm text-[var(--text-secondary)] transition-opacity duration-150 group-hover:opacity-0">
                          {virtualRow.index + 1}
                        </span>
                        <span className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                          <Play className="h-4 w-4 fill-current text-[var(--text-primary)]" aria-hidden="true" />
                        </span>
                      </>
                    )}
                  </div>

                  <img
                    src={track.coverHash ? `/api/covers/${track.coverHash}` : defaultCover}
                    alt=""
                    loading="lazy"
                    className="h-11 w-11 shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-hover)] object-cover"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p
                        className={`truncate text-[15px] font-medium ${
                          isCurrent ? 'font-semibold text-[var(--accent)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        {track.title}
                      </p>
                      {track.hasLrc && (
                        <span className="shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-[var(--text-secondary)]">
                          LRC
                        </span>
                      )}
                    </div>
                    <p className="truncate text-sm text-[var(--text-secondary)]">{track.artist}</p>
                  </div>

                  <span className="hidden w-52 truncate text-sm text-[var(--text-secondary)] lg:block">
                    {track.album}
                  </span>

                  <span className="w-16 shrink-0 text-right tabular-nums text-sm text-[var(--text-secondary)]">
                    {formatTime(track.duration)}
                  </span>
                </button>

                <div className="flex w-24 shrink-0 items-center justify-end gap-1.5">
                  {onToggleFavorite && (
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(track)}
                      aria-label={
                        track.isFavorite
                          ? `Bỏ thích ${track.title}`
                          : `Thích ${track.title}`
                      }
                      aria-pressed={track.isFavorite}
                      className={`cursor-pointer rounded p-1.5 transition-all duration-150 ease-out hover:bg-[var(--bg-active)] active:scale-95 ${
                        track.isFavorite
                          ? 'text-[var(--accent)]'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Heart
                        className={`h-4 w-4 ${track.isFavorite ? 'fill-current' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  )}

                  {onMoveItem && (
                    <>
                      <button
                        type="button"
                        disabled={virtualRow.index === 0}
                        onClick={() => onMoveItem(virtualRow.index, 'up')}
                        aria-label={`Di chuyển ${track.title} lên`}
                        className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] active:scale-95 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={virtualRow.index === items.length - 1}
                        onClick={() => onMoveItem(virtualRow.index, 'down')}
                        aria-label={`Di chuyển ${track.title} xuống`}
                        className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] active:scale-95 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </>
                  )}

                  {onAddToPlaylist && (
                    <button
                      type="button"
                      onClick={() => onAddToPlaylist(track)}
                      aria-label={`Thêm ${track.title} vào playlist`}
                      className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] active:scale-95"
                    >
                      <ListPlus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}

                  {onRemoveFromPlaylist && playlistItemId !== undefined && (
                    <button
                      type="button"
                      onClick={() => onRemoveFromPlaylist(playlistItemId)}
                      aria-label={`Xóa ${track.title} khỏi playlist`}
                      className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-active)] hover:text-[var(--destructive)] active:scale-95"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
