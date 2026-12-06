import { memo, useRef } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, Heart, ListPlus, Trash2 } from 'lucide-react';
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
  onPlay: (track: Track) => void;
  onToggleFavorite?: (track: Track) => void;
  onAddToPlaylist?: (track: Track) => void;
  onRemoveFromPlaylist?: (itemId: number) => void;
  onMoveItem?: (index: number, direction: 'up' | 'down') => void;
}

const ROW_HEIGHT = 56;

export const VirtualizedTrackList = memo(function VirtualizedTrackList({
  items,
  currentTrackId,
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
    <div className="flex min-h-0 flex-1 flex-col rounded-lg border border-[#282828] bg-[#181818]">
      <div className="flex items-center gap-3 border-b border-[#282828] px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-[#B3B3B3]">
        <span className="w-7 text-center">#</span>
        <span className="min-w-0 flex-1">Tiêu đề</span>
        <span className="hidden w-48 md:block">Album</span>
        <span className="w-14 text-right">Thời lượng</span>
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
                className={`group flex items-center gap-3 border-b border-[#282828]/40 px-4 transition hover:bg-[#282828] ${
                  isCurrent ? 'bg-[#282828]/80' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={() => onPlay(track)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
                >
                  <span
                    className={`w-7 shrink-0 text-center tabular-nums text-xs ${
                      isCurrent ? 'font-bold text-[#1DB954]' : 'text-[#B3B3B3]'
                    }`}
                  >
                    {virtualRow.index + 1}
                  </span>

                  <img
                    src={track.coverHash ? `/api/covers/${track.coverHash}` : defaultCover}
                    alt=""
                    loading="lazy"
                    className="h-10 w-10 shrink-0 rounded bg-[#282828] object-cover"
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p
                        className={`truncate text-sm font-medium ${
                          isCurrent ? 'text-[#1DB954]' : 'text-white'
                        }`}
                      >
                        {track.title}
                      </p>
                      {track.hasLrc && (
                        <span className="shrink-0 rounded border border-[#333333] px-1 py-0.5 text-[10px] font-semibold text-[#B3B3B3]">
                          LRC
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-[#B3B3B3]">{track.artist}</p>
                  </div>

                  <span className="hidden w-48 truncate text-xs text-[#B3B3B3] md:block">
                    {track.album}
                  </span>

                  <span className="w-14 shrink-0 text-right tabular-nums text-xs text-[#B3B3B3]">
                    {formatTime(track.duration)}
                  </span>
                </button>

                <div className="flex w-24 shrink-0 items-center justify-end gap-1">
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
                      className={`cursor-pointer rounded p-1.5 transition hover:bg-[#333333] ${
                        track.isFavorite
                          ? 'text-[#1DB954]'
                          : 'text-[#B3B3B3] hover:text-white'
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
                        className="cursor-pointer rounded p-1 text-[#B3B3B3] hover:bg-[#333333] hover:text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={virtualRow.index === items.length - 1}
                        onClick={() => onMoveItem(virtualRow.index, 'down')}
                        aria-label={`Di chuyển ${track.title} xuống`}
                        className="cursor-pointer rounded p-1 text-[#B3B3B3] hover:bg-[#333333] hover:text-white disabled:opacity-30"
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
                      className="cursor-pointer rounded p-1.5 text-[#B3B3B3] transition hover:bg-[#333333] hover:text-white"
                    >
                      <ListPlus className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}

                  {onRemoveFromPlaylist && playlistItemId !== undefined && (
                    <button
                      type="button"
                      onClick={() => onRemoveFromPlaylist(playlistItemId)}
                      aria-label={`Xóa ${track.title} khỏi playlist`}
                      className="cursor-pointer rounded p-1.5 text-[#B3B3B3] transition hover:bg-[#EF4444]/15 hover:text-[#EF4444]"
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
