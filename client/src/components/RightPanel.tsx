import { useEffect, useRef, useState } from 'react';
import { Sliders } from 'lucide-react';
import type { LyricsResponse, Track } from '@localify/shared';
import defaultCover from '../assets/default-cover.svg';
import { EQ_LABELS, EQ_PRESETS } from '../hooks/useWebAudioEq';

export type RightTab = 'queue' | 'lyrics' | 'eq';

interface RightPanelProps {
  activeTab: RightTab;
  onTabChange: (tab: RightTab) => void;
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  currentTime: number;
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

export function RightPanel({
  activeTab,
  onTabChange,
  queue,
  currentIndex,
  currentTrack,
  currentTime,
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
  const [lyrics, setLyrics] = useState<LyricsResponse | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const activeLineRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!currentTrack || !currentTrack.hasLrc) {
      setLyrics(null);
      return;
    }

    let cancelled = false;
    setLyricsLoading(true);
    fetch(`/api/tracks/${currentTrack.id}/lyrics`)
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as LyricsResponse;
      })
      .then((data) => {
        if (!cancelled) setLyrics(data);
      })
      .catch(() => {
        if (!cancelled) setLyrics(null);
      })
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, currentTrack?.hasLrc]);

  let activeLineIndex = -1;
  if (lyrics?.synced) {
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
    if (activeTab === 'lyrics' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineIndex, activeTab]);

  const tabClass = (tab: RightTab) =>
    `cursor-pointer border-b-2 pb-2 text-xs font-semibold uppercase tracking-wider transition ${
      activeTab === tab
        ? 'border-[#1DB954] text-white'
        : 'border-transparent text-[#B3B3B3] hover:text-white'
    }`;

  return (
    <aside className="flex w-80 shrink-0 flex-col rounded-lg bg-[#121212] p-4">
      <div className="flex items-center gap-5 border-b border-[#282828]">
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

      {/* Queue Tab */}
      {activeTab === 'queue' && (
        <div className="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto">
          {currentTrack ? (
            <>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#B3B3B3]">
                  Đang phát
                </p>
                <div className="flex items-center gap-2.5 rounded-md bg-[#181818] p-2">
                  <img
                    src={
                      currentTrack.coverHash
                        ? `/api/covers/${currentTrack.coverHash}`
                        : defaultCover
                    }
                    alt=""
                    className="h-10 w-10 rounded object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#1DB954]">
                      {currentTrack.title}
                    </p>
                    <p className="truncate text-xs text-[#B3B3B3]">{currentTrack.artist}</p>
                  </div>
                </div>
              </div>

              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#B3B3B3]">
                  Tiếp theo ({Math.max(0, queue.length - currentIndex - 1)})
                </p>
                <div className="space-y-1">
                  {queue.slice(currentIndex + 1).map((t, offset) => {
                    const idx = currentIndex + 1 + offset;
                    return (
                      <button
                        key={`${t.id}-${idx}`}
                        type="button"
                        onClick={() => onJumpToQueueIndex(idx)}
                        className="flex w-full cursor-pointer items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-[#282828]"
                      >
                        <img
                          src={t.coverHash ? `/api/covers/${t.coverHash}` : defaultCover}
                          alt=""
                          className="h-8 w-8 rounded object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-medium text-white">{t.title}</p>
                          <p className="truncate text-[11px] text-[#B3B3B3]">{t.artist}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <p className="text-sm text-[#B3B3B3]">Chọn một bài hát để xem hàng đợi phát.</p>
          )}
        </div>
      )}

      {/* Lyrics Tab */}
      {activeTab === 'lyrics' && (
        <div className="mt-4 min-h-0 flex-1 overflow-y-auto">
          {!currentTrack ? (
            <p className="text-sm text-[#B3B3B3]">Chưa có bài hát đang phát.</p>
          ) : lyricsLoading ? (
            <p className="text-sm text-[#B3B3B3]">Đang tải lời bài hát...</p>
          ) : !lyrics || lyrics.lines.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#282828] p-4 text-xs leading-relaxed text-[#B3B3B3]">
              Bài hát này chưa có file lời <code className="text-white">.lrc</code>. Hãy đặt file{' '}
              <code className="text-white">.lrc</code> cùng tên trong thư mục chứa bài hát rồi quét lại.
            </div>
          ) : (
            <div className="space-y-2 py-4">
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
                    className={`block w-full cursor-pointer rounded px-2 py-1 text-left text-sm leading-relaxed transition ${
                      isActive
                        ? 'font-bold text-[#1DB954]'
                        : idx < activeLineIndex
                          ? 'text-[#737373] hover:text-white'
                          : 'text-[#B3B3B3] hover:text-white'
                    }`}
                  >
                    {line.text || '♪'}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Equalizer 10-band Tab */}
      {activeTab === 'eq' && (
        <div className="mt-4 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-[#1DB954]" aria-hidden="true" />
              <span className="text-sm font-semibold text-white">10-Band EQ</span>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={eqEnabled}
              aria-label="Bật tắt Equalizer"
              onClick={onToggleEq}
              className={`cursor-pointer rounded-full px-3 py-1 text-xs font-semibold transition ${
                eqEnabled
                  ? 'bg-[#1DB954] text-black'
                  : 'border border-[#333333] bg-[#181818] text-[#B3B3B3]'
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
              className="flex-1 cursor-pointer rounded-md border border-[#333333] bg-[#181818] px-2.5 py-1.5 text-xs text-white focus:border-[#1DB954] focus:outline-none"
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
              className="cursor-pointer rounded-md border border-[#333333] bg-[#181818] px-2.5 py-1.5 text-xs text-[#B3B3B3] hover:text-white"
            >
              Reset
            </button>
          </div>

          <div className="grid grid-cols-5 gap-x-2 gap-y-3 rounded-lg border border-[#282828] bg-[#181818] p-3">
            {EQ_LABELS.map((label, idx) => (
              <div key={label} className="flex flex-col items-center gap-1">
                <span className="tabular-nums text-[10px] text-[#B3B3B3]">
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
                  className="h-24 w-4 cursor-pointer accent-[#1DB954]"
                />
                <span className="tabular-nums text-[10px] font-medium text-[#737373]">
                  {label}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
