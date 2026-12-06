import { memo, useEffect, useRef, useState } from 'react';
import { Sliders, X } from 'lucide-react';
import type { LyricsResponse, Track } from '@localify/shared';
import defaultCover from '../assets/default-cover.svg';
import { useAudioProgress, type AudioProgress } from '../hooks/useAudioPlayer';
import { EQ_LABELS, EQ_PRESETS } from '../hooks/useWebAudioEq';
import { isLyricsPayload, readJsonResponse } from '../utils/api';

export type RightTab = 'queue' | 'lyrics' | 'eq';

interface LyricsSyncListProps {
  lyrics: LyricsResponse;
  isOpen: boolean;
  subscribeProgress: (listener: () => void) => () => void;
  getProgressSnapshot: () => AudioProgress;
  onSeek: (time: number) => void;
}

const LyricsSyncList = memo(function LyricsSyncList({
  lyrics,
  isOpen,
  subscribeProgress,
  getProgressSnapshot,
  onSeek,
}: LyricsSyncListProps) {
  const { currentTime } = useAudioProgress(subscribeProgress, getProgressSnapshot);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  let activeLineIndex = -1;
  if (lyrics.synced) {
    const adjustedTime = currentTime + (lyrics.offsetMs || 0) / 1000;
    for (let i = 0; i < lyrics.lines.length; i++) {
      if (lyrics.lines[i].time <= adjustedTime) {
        activeLineIndex = i;
      } else {
        break;
      }
    }
  }

  useEffect(() => {
    if (isOpen && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineIndex, isOpen]);

  return (
    <div className="space-y-2 py-2">
      {lyrics.lines.map((line, idx) => {
        const isActive = idx === activeLineIndex;
        return (
          <button
            key={`${line.time}-${idx}`}
            ref={isActive ? activeLineRef : null}
            type="button"
            onClick={() => {
              if (lyrics.synced) onSeek(line.time);
            }}
            className={`block w-full cursor-pointer rounded-md px-2.5 py-1.5 text-left text-[15px] leading-relaxed transition-all duration-150 ease-out active:scale-95 ${
              isActive
                ? 'bg-[var(--accent-tint)] font-semibold text-[var(--accent)]'
                : idx < activeLineIndex
                  ? 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {line.text || '♪'}
          </button>
        );
      })}
    </div>
  );
});

interface RightPanelProps {
  isOpen: boolean;
  activeTab: RightTab;
  onTabChange: (tab: RightTab) => void;
  onClose: () => void;
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  subscribeProgress: (listener: () => void) => () => void;
  getProgressSnapshot: () => AudioProgress;
  onJumpToQueueIndex: (index: number) => void;
  onSeek: (time: number) => void;
  eqEnabled: boolean;
  eqPreset: string;
  eqGains: number[];
  onToggleEq: () => void;
  onSelectEqPreset: (name: string) => void;
  onSetBandGain: (index: number, gain: number) => void;
  onResetEq: () => void;
}

export const RightPanel = memo(function RightPanel({
  isOpen,
  activeTab,
  onTabChange,
  onClose,
  queue,
  currentIndex,
  currentTrack,
  subscribeProgress,
  getProgressSnapshot,
  onJumpToQueueIndex,
  onSeek,
  eqEnabled,
  eqPreset,
  eqGains,
  onToggleEq,
  onSelectEqPreset,
  onSetBandGain,
  onResetEq,
}: RightPanelProps) {
  const [lyricsState, setLyricsState] = useState<{
    trackId: number;
    data: LyricsResponse | null;
  } | null>(null);

  const trackId = currentTrack?.id ?? null;
  const hasLrc = currentTrack?.hasLrc ?? false;

  useEffect(() => {
    if (!trackId || !hasLrc) {
      return;
    }

    let cancelled = false;
    fetch(`/api/tracks/${trackId}/lyrics`)
      .then(async (res) => {
        if (!res.ok) return null;
        return readJsonResponse(res, isLyricsPayload);
      })
      .then((data) => {
        if (!cancelled) {
          setLyricsState({ trackId, data });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLyricsState({ trackId, data: null });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [trackId, hasLrc]);

  const lyrics = trackId && hasLrc && lyricsState?.trackId === trackId ? lyricsState.data : null;
  const lyricsLoading = Boolean(trackId && hasLrc && lyricsState?.trackId !== trackId);

  const tabClass = (tab: RightTab) =>
    `cursor-pointer border-b-2 pb-2.5 text-xs font-semibold uppercase tracking-wider transition-colors duration-150 ease-out ${
      activeTab === tab
        ? 'border-[var(--accent)] text-[var(--text-primary)]'
        : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
    }`;

  return (
    <aside
      aria-hidden={!isOpen}
      className={`flex shrink-0 flex-col overflow-hidden rounded-md bg-[var(--bg-surface)] transition-all duration-250 ease-[cubic-bezier(0.16,1,0.3,1)] ${
        isOpen
          ? 'w-[340px] translate-x-0 border border-[var(--border-subtle)] p-5 opacity-100'
          : 'pointer-events-none w-0 translate-x-4 border-0 p-0 opacity-0'
      }`}
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-5">
          <button type="button" onClick={() => onTabChange('queue')} className={tabClass('queue')}>
            Queue
          </button>
          <button type="button" onClick={() => onTabChange('lyrics')} className={tabClass('lyrics')}>
            Lyrics
          </button>
          <button type="button" onClick={() => onTabChange('eq')} className={tabClass('eq')}>
            Equalizer
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng bảng bên phải"
          className="mb-1.5 cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Queue Tab */}
      {activeTab === 'queue' && (
        <div
          key="panel-queue"
          className="animate-section-enter mt-4 min-h-0 flex-1 space-y-5 overflow-y-auto pr-1"
        >
          {currentTrack ? (
            <>
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Đang phát
                </p>
                <div className="flex items-center gap-3 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                  <img
                    src={
                      currentTrack.coverHash
                        ? `/api/covers/${currentTrack.coverHash}`
                        : defaultCover
                    }
                    alt=""
                    className="h-11 w-11 rounded border border-[var(--border-subtle)] object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-[var(--accent)]">
                      {currentTrack.title}
                    </p>
                    <p className="truncate text-sm text-[var(--text-secondary)]">
                      {currentTrack.artist}
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  Tiếp theo (<span className="tabular-nums">{Math.max(0, queue.length - currentIndex - 1)}</span>)
                </p>
                <div className="space-y-1">
                  {queue.slice(currentIndex + 1).map((t, offset) => {
                    const idx = currentIndex + 1 + offset;
                    return (
                      <button
                        key={`${t.id}-${idx}`}
                        type="button"
                        onClick={() => onJumpToQueueIndex(idx)}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-md p-2 text-left transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95"
                      >
                        <img
                          src={t.coverHash ? `/api/covers/${t.coverHash}` : defaultCover}
                          alt=""
                          className="h-9 w-9 rounded border border-[var(--border-subtle)] object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {t.title}
                          </p>
                          <p className="truncate text-xs text-[var(--text-secondary)]">
                            {t.artist}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-[var(--text-secondary)]">
              Chọn một bài hát để xem hàng đợi phát.
            </p>
          )}
        </div>
      )}

      {/* Lyrics Tab */}
      {activeTab === 'lyrics' && (
        <div
          key="panel-lyrics"
          className="animate-section-enter mt-4 min-h-0 flex-1 overflow-y-auto pr-1"
        >
          {!currentTrack ? (
            <p className="text-sm text-[var(--text-secondary)]">Chưa có bài hát đang phát.</p>
          ) : lyricsLoading ? (
            <p className="text-sm text-[var(--text-secondary)]">Đang tải lời bài hát...</p>
          ) : !lyrics || lyrics.lines.length === 0 ? (
            <div className="rounded-md border border-dashed border-[var(--border-strong)] p-4 text-sm leading-relaxed text-[var(--text-secondary)]">
              Bài hát này chưa có file lời <code className="text-[var(--text-primary)]">.lrc</code>. Hãy
              đặt file <code className="text-[var(--text-primary)]">.lrc</code> cùng tên trong thư mục
              chứa bài hát rồi quét lại.
            </div>
          ) : (
            <LyricsSyncList
              lyrics={lyrics}
              isOpen={isOpen}
              subscribeProgress={subscribeProgress}
              getProgressSnapshot={getProgressSnapshot}
              onSeek={onSeek}
            />
          )}
        </div>
      )}

      {/* Equalizer 10-band Tab */}
      {activeTab === 'eq' && (
        <div
          key="panel-eq"
          className="animate-section-enter mt-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span className="text-sm font-bold uppercase tracking-wider text-[var(--text-primary)]">
                10-Band EQ
              </span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={eqEnabled}
              aria-label="Bật tắt Equalizer"
              onClick={onToggleEq}
              className={`cursor-pointer rounded px-3 py-1 text-xs font-semibold transition-all duration-150 ease-out active:scale-95 ${
                eqEnabled
                  ? 'bg-[var(--accent)] text-[var(--on-accent)]'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {eqEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Chọn EQ Preset"
              value={eqPreset}
              onChange={(e) => onSelectEqPreset(e.target.value)}
              className="flex-1 cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] transition-colors duration-150 ease-out focus:border-[var(--accent)] focus:outline-none"
            >
              {Object.keys(EQ_PRESETS).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
              {eqPreset === 'Custom' && <option value="Custom">Custom</option>}
            </select>

            <button
              type="button"
              onClick={onResetEq}
              className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
            >
              Reset
            </button>
          </div>

          <div className="grid grid-cols-5 gap-x-2 gap-y-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            {EQ_LABELS.map((label, idx) => (
              <div key={label} className="flex flex-col items-center gap-1.5">
                <span className="tabular-nums text-xs text-[var(--text-secondary)]">
                  {eqGains[idx] > 0 ? `+${eqGains[idx]}` : eqGains[idx]}
                </span>
                <input
                  type="range"
                  aria-label={`EQ ${label}Hz`}
                  min={-12}
                  max={12}
                  step={1}
                  value={eqGains[idx]}
                  onChange={(e) => onSetBandGain(idx, Number(e.target.value))}
                  style={{ writingMode: 'vertical-lr', direction: 'rtl' }}
                  className="h-24 w-4 cursor-pointer accent-[var(--accent)]"
                />
                <span className="tabular-nums text-xs font-medium text-[var(--text-muted)]">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
});
