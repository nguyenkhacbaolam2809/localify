import {
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Track } from '@localify/shared';
import defaultCover from '../assets/default-cover.svg';
import { formatTime, type RepeatMode } from '../hooks/useAudioPlayer';

interface PlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
}

export function PlayerBar({
  track,
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  shuffle,
  repeat,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
}: PlayerBarProps) {
  const coverSrc = track?.coverHash ? `/api/covers/${track.coverHash}` : defaultCover;
  const maxDuration = duration > 0 ? duration : 1;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / maxDuration) * 100));

  return (
    <footer className="flex h-[88px] shrink-0 items-center justify-between border-t border-[#282828] bg-[#09090B] px-4">
      {/* Left: Track Info */}
      <div className="flex w-[30%] min-w-0 items-center gap-3">
        <img
          src={coverSrc}
          alt={track ? `${track.title} cover` : 'Default album cover'}
          className="h-14 w-14 shrink-0 rounded bg-[#282828] object-cover"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-white">
            {track ? track.title : 'Chưa chọn bài hát'}
          </p>
          <p className="truncate text-xs text-[#B3B3B3]">
            {track ? track.artist : 'Localify Offline Engine'}
          </p>
        </div>
      </div>

      {/* Center: Playback Controls & Seek Bar */}
      <div className="flex w-[40%] max-w-xl flex-col items-center gap-1.5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Shuffle"
            aria-pressed={shuffle}
            className={`cursor-pointer transition ${
              shuffle ? 'text-[#1DB954]' : 'text-[#B3B3B3] hover:text-white'
            }`}
          >
            <Shuffle className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onPrev}
            disabled={!track}
            aria-label="Previous track"
            className="cursor-pointer text-[#B3B3B3] transition hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SkipBack className="h-5 w-5 fill-current" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!track}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white text-black transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isPlaying ? (
              <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={!track}
            aria-label="Next track"
            className="cursor-pointer text-[#B3B3B3] transition hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SkipForward className="h-5 w-5 fill-current" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repeat: ${repeat}`}
            aria-pressed={repeat !== 'off'}
            className={`cursor-pointer transition ${
              repeat !== 'off' ? 'text-[#1DB954]' : 'text-[#B3B3B3] hover:text-white'
            }`}
          >
            {repeat === 'one' ? (
              <Repeat1 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Repeat className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        <div className="flex w-full items-center gap-2">
          <span className="w-10 text-right tabular-nums text-[11px] text-[#B3B3B3]">
            {formatTime(currentTime)}
          </span>
          <input
            type="range"
            aria-label="Seek audio position"
            min={0}
            max={maxDuration}
            step={0.5}
            value={Math.min(currentTime, maxDuration)}
            disabled={!track}
            onChange={(e) => onSeek(Number(e.target.value))}
            style={{
              background: `linear-gradient(to right, #1DB954 ${progressPercent}%, #333333 ${progressPercent}%)`,
            }}
            className="h-1 flex-1 cursor-pointer appearance-none rounded-full accent-white disabled:cursor-not-allowed"
          />
          <span className="w-10 tabular-nums text-[11px] text-[#B3B3B3]">
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {/* Right: Volume */}
      <div className="flex w-[30%] items-center justify-end gap-2">
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute' : 'Mute'}
          aria-pressed={isMuted}
          className="cursor-pointer text-[#B3B3B3] transition hover:text-white"
        >
          {isMuted || volume === 0 ? (
            <VolumeX className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        <input
          type="range"
          aria-label="Volume"
          min={0}
          max={1}
          step={0.01}
          value={isMuted ? 0 : volume}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          className="h-1 w-24 cursor-pointer appearance-none rounded-full bg-[#333333] accent-[#1DB954]"
        />
      </div>
    </footer>
  );
}
