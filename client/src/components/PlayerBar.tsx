import { useState } from 'react';
import {
  Heart,
  ListMusic,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { Track } from '@localify/shared';
import defaultCover from '../assets/default-cover.svg';
import { formatTime, type RepeatMode } from '../hooks/useAudioPlayer';
import type { RightTab } from './RightPanel';

interface PlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackRate: number;
  sleepSecondsLeft: number | null;
  sleepOnTrackEnd: boolean;
  eqEnabled: boolean;
  rightTab: RightTab;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onPlaybackRateChange: (rate: number) => void;
  onStartSleepTimer: (minutes: number | 'end') => void;
  onCancelSleepTimer: () => void;
  onSelectRightTab: (tab: RightTab) => void;
  onToggleFavorite: (track: Track) => void;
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
  playbackRate,
  sleepSecondsLeft,
  sleepOnTrackEnd,
  eqEnabled,
  rightTab,
  onTogglePlay,
  onNext,
  onPrev,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onPlaybackRateChange,
  onStartSleepTimer,
  onCancelSleepTimer,
  onSelectRightTab,
  onToggleFavorite,
}: PlayerBarProps) {
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [showSleepMenu, setShowSleepMenu] = useState(false);
  const coverSrc = track?.coverHash ? `/api/covers/${track.coverHash}` : defaultCover;
  const maxDuration = duration > 0 ? duration : 1;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / maxDuration) * 100));
  const volPercent = Math.round((isMuted ? 0 : volume) * 100);

  return (
    <footer className="flex h-[80px] shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-player)] px-4">
      {/* Left: Track Info */}
      <div className="flex w-[30%] min-w-0 items-center gap-3">
        <img
          src={coverSrc}
          alt={track ? `${track.title} cover` : 'Default album cover'}
          className="h-12 w-12 shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-[var(--text-primary)]">
            {track ? track.title : 'Chưa chọn bài hát'}
          </p>
          <p className="truncate text-xs text-[var(--text-secondary)]">
            {track ? track.artist : 'Localify Hi-Fi Audio Deck'}
          </p>
        </div>
        {track && (
          <button
            type="button"
            onClick={() => onToggleFavorite(track)}
            aria-label={track.isFavorite ? 'Bỏ thích bài đang phát' : 'Thích bài đang phát'}
            aria-pressed={track.isFavorite}
            className={`cursor-pointer rounded p-1.5 transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] ${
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
      </div>

      {/* Center: Playback Controls & Seek Bar */}
      <div className="flex w-[40%] max-w-xl flex-col items-center gap-1.5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Shuffle"
            aria-pressed={shuffle}
            className={`cursor-pointer rounded p-1 transition-colors duration-150 ease-out ${
              shuffle
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Shuffle className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onPrev}
            disabled={!track}
            aria-label="Previous track"
            className="cursor-pointer rounded p-1 text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SkipBack className="h-4 w-4 fill-current" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!track}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] transition-colors duration-150 ease-out hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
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
            className="cursor-pointer rounded p-1 text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SkipForward className="h-4 w-4 fill-current" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repeat: ${repeat}`}
            aria-pressed={repeat !== 'off'}
            className={`cursor-pointer rounded p-1 transition-colors duration-150 ease-out ${
              repeat !== 'off'
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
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
          <span className="w-10 text-right tabular-nums text-[11px] text-[var(--text-secondary)]">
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
              background: `linear-gradient(to right, var(--accent) ${progressPercent}%, rgba(255,255,255,0.12) ${progressPercent}%)`,
            }}
            className="hifi-range h-1 flex-1 cursor-pointer disabled:cursor-not-allowed"
          />
          <span className="w-10 tabular-nums text-[11px] text-[var(--text-secondary)]">
            {formatTime(duration)}
          </span>
        </div>
      </div>

      {/* Right: Speed, Sleep Timer, Panel Toggles & Volume */}
      <div className="relative flex w-[30%] items-center justify-end gap-2">
        {/* Playback Speed */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowSpeedMenu((v) => !v);
              setShowSleepMenu(false);
            }}
            aria-label="Tốc độ phát"
            className={`cursor-pointer rounded border px-1.5 py-0.5 tabular-nums text-[11px] font-semibold transition-colors duration-150 ease-out ${
              playbackRate !== 1
                ? 'border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
          </button>
          {showSpeedMenu && (
            <div className="absolute right-0 bottom-8 z-40 w-24 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1">
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => {
                    onPlaybackRateChange(rate);
                    setShowSpeedMenu(false);
                  }}
                  className={`block w-full cursor-pointer rounded px-2 py-1 text-left tabular-nums text-xs transition-colors duration-150 ease-out ${
                    playbackRate === rate
                      ? 'bg-[var(--bg-active)] font-semibold text-[var(--accent)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {rate}x
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Sleep Timer */}
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setShowSleepMenu((v) => !v);
              setShowSpeedMenu(false);
            }}
            aria-label="Hẹn giờ tắt nhạc"
            className={`flex cursor-pointer items-center gap-1 rounded p-1 transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] ${
              sleepSecondsLeft !== null || sleepOnTrackEnd
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Timer className="h-4 w-4" aria-hidden="true" />
            {sleepSecondsLeft !== null && (
              <span className="tabular-nums text-[10px]">{formatTime(sleepSecondsLeft)}</span>
            )}
          </button>
          {showSleepMenu && (
            <div className="absolute right-0 bottom-8 z-40 w-36 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1">
              {[15, 30, 45, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    onStartSleepTimer(mins);
                    setShowSleepMenu(false);
                  }}
                  className="block w-full cursor-pointer rounded px-2 py-1 text-left text-xs text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  {mins} phút
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  onStartSleepTimer('end');
                  setShowSleepMenu(false);
                }}
                className="block w-full cursor-pointer rounded px-2 py-1 text-left text-xs text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                Hết bài hiện tại
              </button>
              {(sleepSecondsLeft !== null || sleepOnTrackEnd) && (
                <button
                  type="button"
                  onClick={() => {
                    onCancelSleepTimer();
                    setShowSleepMenu(false);
                  }}
                  className="block w-full cursor-pointer rounded px-2 py-1 text-left text-xs text-[var(--destructive)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)]"
                >
                  Hủy hẹn giờ
                </button>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onSelectRightTab('lyrics')}
          aria-label="Mở Lyrics"
          className={`cursor-pointer rounded p-1 transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] ${
            rightTab === 'lyrics'
              ? 'text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Mic2 className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onSelectRightTab('eq')}
          aria-label="Mở Equalizer"
          className={`cursor-pointer rounded p-1 transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] ${
            rightTab === 'eq' || eqEnabled
              ? 'text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <Sliders className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => onSelectRightTab('queue')}
          aria-label="Mở Play Queue"
          className={`cursor-pointer rounded p-1 transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] ${
            rightTab === 'queue'
              ? 'text-[var(--accent)]'
              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
          }`}
        >
          <ListMusic className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={isMuted ? 'Unmute' : 'Mute'}
          aria-pressed={isMuted}
          className="cursor-pointer rounded p-1 text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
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
          style={{
            background: `linear-gradient(to right, var(--accent) ${volPercent}%, rgba(255,255,255,0.12) ${volPercent}%)`,
          }}
          className="hifi-range h-1 w-20 cursor-pointer"
        />
      </div>
    </footer>
  );
}
