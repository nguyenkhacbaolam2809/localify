import { memo, useEffect, useRef, useState } from 'react';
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
import {
  formatTime,
  useAudioProgress,
  type AudioProgress,
  type RepeatMode,
} from '../hooks/useAudioPlayer';
import type { RightTab } from './RightPanel';

interface SeekBarProps {
  hasTrack: boolean;
  subscribeProgress: (listener: () => void) => () => void;
  getProgressSnapshot: () => AudioProgress;
  onSeek: (time: number) => void;
}

const PlayerSeekBar = memo(function PlayerSeekBar({
  hasTrack,
  subscribeProgress,
  getProgressSnapshot,
  onSeek,
}: SeekBarProps) {
  const { currentTime, duration } = useAudioProgress(subscribeProgress, getProgressSnapshot);
  const maxDuration = duration > 0 ? duration : 1;
  const progressPercent = Math.min(100, Math.max(0, (currentTime / maxDuration) * 100));

  return (
    <div className="group flex w-full items-center gap-2.5">
      <span className="w-11 text-right tabular-nums text-xs text-[var(--text-secondary)]">
        {formatTime(currentTime)}
      </span>
      <div className="flex h-5 flex-1 items-center">
        <input
          type="range"
          aria-label="Seek audio position"
          min={0}
          max={maxDuration}
          step={0.5}
          value={Math.min(currentTime, maxDuration)}
          disabled={!hasTrack}
          onChange={(e) => onSeek(Number(e.target.value))}
          style={{
            background: `linear-gradient(to right, var(--accent) ${progressPercent}%, rgba(255,255,255,0.14) ${progressPercent}%)`,
          }}
          className="hifi-range h-1 w-full cursor-pointer group-hover:h-2 disabled:cursor-not-allowed"
        />
      </div>
      <span className="w-11 tabular-nums text-xs text-[var(--text-secondary)]">
        {formatTime(duration)}
      </span>
    </div>
  );
});

interface PlayerBarProps {
  track: Track | null;
  isPlaying: boolean;
  volume: number;
  isMuted: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  playbackRate: number;
  sleepSecondsLeft: number | null;
  sleepOnTrackEnd: boolean;
  eqEnabled: boolean;
  rightTab: RightTab;
  rightPanelOpen: boolean;
  subscribeProgress: (listener: () => void) => () => void;
  getProgressSnapshot: () => AudioProgress;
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

export const PlayerBar = memo(function PlayerBar({
  track,
  isPlaying,
  volume,
  isMuted,
  shuffle,
  repeat,
  playbackRate,
  sleepSecondsLeft,
  sleepOnTrackEnd,
  eqEnabled,
  rightTab,
  rightPanelOpen,
  subscribeProgress,
  getProgressSnapshot,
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
  const speedMenuRef = useRef<HTMLDivElement | null>(null);
  const sleepMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showSpeedMenu && !showSleepMenu) return;

    const handleMouseDown = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (speedMenuRef.current && !speedMenuRef.current.contains(target)) {
        setShowSpeedMenu(false);
      }
      if (sleepMenuRef.current && !sleepMenuRef.current.contains(target)) {
        setShowSleepMenu(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowSpeedMenu(false);
        setShowSleepMenu(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showSpeedMenu, showSleepMenu]);

  const coverSrc = track?.coverHash ? `/api/covers/${track.coverHash}` : defaultCover;
  const volPercent = Math.round((isMuted ? 0 : volume) * 100);

  return (
    <footer className="flex h-[88px] shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-player)] px-5">
      {/* Left: Track Info */}
      <div className="flex w-[30%] min-w-0 items-center gap-3.5">
        <img
          src={coverSrc}
          alt={track ? `${track.title} cover` : 'Default album cover'}
          className="h-14 w-14 shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] object-cover"
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
            {track ? track.title : 'Chưa chọn bài hát'}
          </p>
          <p className="truncate text-sm text-[var(--text-secondary)]">
            {track ? track.artist : 'Localify Hi-Fi Audio Deck'}
          </p>
        </div>
        {track && (
          <button
            type="button"
            onClick={() => onToggleFavorite(track)}
            aria-label={track.isFavorite ? 'Bỏ thích bài đang phát' : 'Thích bài đang phát'}
            aria-pressed={track.isFavorite}
            className={`cursor-pointer rounded p-2 transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95 ${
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

      {/* Center: Playback Controls & Expandable Seek Bar */}
      <div className="flex w-[40%] max-w-xl flex-col items-center gap-1.5">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Shuffle"
            aria-pressed={shuffle}
            className={`cursor-pointer rounded p-1.5 transition-all duration-150 ease-out active:scale-95 ${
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
            className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:text-[var(--text-primary)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SkipBack className="h-4 w-4 fill-current" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!track}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[var(--accent)] text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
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
            className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:text-[var(--text-primary)] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <SkipForward className="h-4 w-4 fill-current" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repeat: ${repeat}`}
            aria-pressed={repeat !== 'off'}
            className={`cursor-pointer rounded p-1.5 transition-all duration-150 ease-out active:scale-95 ${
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

        <PlayerSeekBar
          hasTrack={Boolean(track)}
          subscribeProgress={subscribeProgress}
          getProgressSnapshot={getProgressSnapshot}
          onSeek={onSeek}
        />
      </div>

      {/* Right: Speed, Sleep Timer, Collapsible Panel Toggles & Volume */}
      <div className="relative flex w-[30%] items-center justify-end gap-2">
        {/* Playback Speed */}
        <div ref={speedMenuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setShowSpeedMenu((v) => !v);
              setShowSleepMenu(false);
            }}
            aria-label="Tốc độ phát"
            aria-expanded={showSpeedMenu}
            className={`cursor-pointer rounded border px-2 py-1 tabular-nums text-xs font-semibold transition-all duration-150 ease-out active:scale-95 ${
              playbackRate !== 1
                ? 'border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--accent)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {playbackRate.toFixed(2).replace(/\.00$/, '.0')}x
          </button>
          {showSpeedMenu && (
            <div className="animate-modal-enter absolute right-0 bottom-9 z-40 w-24 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1">
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => {
                    onPlaybackRateChange(rate);
                    setShowSpeedMenu(false);
                  }}
                  className={`block w-full cursor-pointer rounded px-2.5 py-1.5 text-left tabular-nums text-xs transition-colors duration-150 ease-out ${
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
        <div ref={sleepMenuRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setShowSleepMenu((v) => !v);
              setShowSpeedMenu(false);
            }}
            aria-label="Hẹn giờ tắt nhạc"
            aria-expanded={showSleepMenu}
            className={`flex cursor-pointer items-center gap-1 rounded p-1.5 transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95 ${
              sleepSecondsLeft !== null || sleepOnTrackEnd
                ? 'text-[var(--accent)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Timer className="h-4 w-4" aria-hidden="true" />
            {sleepSecondsLeft !== null && (
              <span className="tabular-nums text-xs">{formatTime(sleepSecondsLeft)}</span>
            )}
          </button>
          {showSleepMenu && (
            <div className="animate-modal-enter absolute right-0 bottom-9 z-40 w-40 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1">
              {[15, 30, 45, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    onStartSleepTimer(mins);
                    setShowSleepMenu(false);
                  }}
                  className="block w-full cursor-pointer rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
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
                className="block w-full cursor-pointer rounded px-2.5 py-1.5 text-left text-xs text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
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
                  className="block w-full cursor-pointer rounded px-2.5 py-1.5 text-left text-xs text-[var(--destructive)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)]"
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
          aria-pressed={rightPanelOpen && rightTab === 'lyrics'}
          className={`cursor-pointer rounded p-1.5 transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95 ${
            rightPanelOpen && rightTab === 'lyrics'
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
          aria-pressed={rightPanelOpen && rightTab === 'eq'}
          className={`cursor-pointer rounded p-1.5 transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95 ${
            (rightPanelOpen && rightTab === 'eq') || eqEnabled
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
          aria-pressed={rightPanelOpen && rightTab === 'queue'}
          className={`cursor-pointer rounded p-1.5 transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95 ${
            rightPanelOpen && rightTab === 'queue'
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
          className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
        >
          {isMuted || volume === 0 ? (
            <VolumeX className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
        <div className="group flex h-5 items-center">
          <input
            type="range"
            aria-label="Volume"
            min={0}
            max={1}
            step={0.01}
            value={isMuted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            style={{
              background: `linear-gradient(to right, var(--accent) ${volPercent}%, rgba(255,255,255,0.14) ${volPercent}%)`,
            }}
            className="hifi-range h-1 w-20 cursor-pointer group-hover:h-1.5"
          />
        </div>
      </div>
    </footer>
  );
});
