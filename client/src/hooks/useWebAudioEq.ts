import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { isRecord } from '../utils/api';

declare global {
  interface Window {
    webkitAudioContext?: typeof AudioContext;
  }
}

export const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000] as const;

export const EQ_LABELS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'] as const;

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [7, 6, 5, 3, 1, 0, 0, 0, 1, 2],
  Rock: [5, 4, 2, -1, -2, 0, 2, 4, 5, 5],
  Pop: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2],
  Vocal: [-2, -2, -1, 2, 4, 5, 4, 2, 0, -1],
  Jazz: [3, 2, 1, 2, -1, -1, 0, 1, 2, 3],
  Classical: [4, 3, 2, 1, -1, -1, 0, 2, 3, 4],
};

const EQ_STORAGE_KEY = 'localify:eq';

interface StoredEq {
  enabled: boolean;
  preset: string;
  gains: number[];
}

function readStoredEq(): StoredEq {
  try {
    const raw = localStorage.getItem(EQ_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (
        isRecord(parsed) &&
        typeof parsed.enabled === 'boolean' &&
        typeof parsed.preset === 'string' &&
        Array.isArray(parsed.gains) &&
        parsed.gains.length === 10
      ) {
        return {
          enabled: parsed.enabled,
          preset: parsed.preset,
          gains: parsed.gains.map((g) => Math.max(-12, Math.min(12, Number(g) || 0))),
        };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { enabled: false, preset: 'Flat', gains: [...EQ_PRESETS.Flat] };
}

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window.AudioContext === 'function') {
    return window.AudioContext;
  }
  if ('webkitAudioContext' in window && typeof window.webkitAudioContext === 'function') {
    return window.webkitAudioContext;
  }
  return null;
}

export function useWebAudioEq(
  audioRef: RefObject<HTMLAudioElement | null>,
  isPlaying: boolean,
) {
  const [initial] = useState<StoredEq>(readStoredEq);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [preset, setPreset] = useState(initial.preset);
  const [gains, setGains] = useState<number[]>(initial.gains);

  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const filtersRef = useRef<BiquadFilterNode[]>([]);
  const connectedAudioRef = useRef<HTMLAudioElement | null>(null);
  const eqStateRef = useRef({ enabled, gains });

  useEffect(() => {
    eqStateRef.current = { enabled, gains };
  }, [enabled, gains]);

  const ensureGraph = useCallback(() => {
    const audioElement = audioRef.current;
    if (!audioElement) return;
    if (ctxRef.current && connectedAudioRef.current === audioElement) {
      if (ctxRef.current.state === 'suspended') {
        void ctxRef.current.resume();
      }
      return;
    }

    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) return;

    const ctx = ctxRef.current ?? new AudioCtx();
    ctxRef.current = ctx;

    if (connectedAudioRef.current !== audioElement) {
      sourceRef.current?.disconnect();
      filtersRef.current.forEach((f) => f.disconnect());

      const { enabled: isEqEnabled, gains: currentGains } = eqStateRef.current;
      const source = ctx.createMediaElementSource(audioElement);
      const filters = EQ_FREQUENCIES.map((freq, index) => {
        const filter = ctx.createBiquadFilter();
        filter.frequency.value = freq;
        filter.type =
          index === 0 ? 'lowshelf' : index === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        filter.Q.value = 1.4;
        filter.gain.value = isEqEnabled ? currentGains[index] : 0;
        return filter;
      });

      source.connect(filters[0]);
      for (let i = 0; i < filters.length - 1; i++) {
        filters[i].connect(filters[i + 1]);
      }
      filters[filters.length - 1].connect(ctx.destination);

      sourceRef.current = source;
      filtersRef.current = filters;
      connectedAudioRef.current = audioElement;
    }

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
  }, [audioRef]);

  // Initialize graph lazily when playback starts (avoids AudioContext autoplay warning on mount)
  useEffect(() => {
    if (isPlaying) {
      ensureGraph();
    }
  }, [isPlaying, ensureGraph]);

  // Sync filter gains smoothly
  useEffect(() => {
    const ctx = ctxRef.current;
    const filters = filtersRef.current;
    if (!ctx || filters.length !== 10) return;

    const now = ctx.currentTime;
    filters.forEach((filter, idx) => {
      const target = enabled ? gains[idx] : 0;
      filter.gain.setTargetAtTime(target, now, 0.015);
    });
  }, [enabled, gains]);

  // Persist EQ settings
  useEffect(() => {
    try {
      localStorage.setItem(EQ_STORAGE_KEY, JSON.stringify({ enabled, preset, gains }));
    } catch {
      // Ignore storage errors
    }
  }, [enabled, preset, gains]);

  // Clean up AudioContext & nodes on unmount
  useEffect(() => {
    return () => {
      sourceRef.current?.disconnect();
      filtersRef.current.forEach((f) => f.disconnect());
      if (ctxRef.current && ctxRef.current.state !== 'closed') {
        void ctxRef.current.close();
      }
      ctxRef.current = null;
      sourceRef.current = null;
      filtersRef.current = [];
      connectedAudioRef.current = null;
    };
  }, []);

  const toggleEnabled = useCallback(() => {
    ensureGraph();
    setEnabled((v) => !v);
  }, [ensureGraph]);

  const selectPreset = useCallback(
    (name: string) => {
      const values = EQ_PRESETS[name];
      if (!values) return;
      ensureGraph();
      setPreset(name);
      setGains([...values]);
      if (!enabled) setEnabled(true);
    },
    [enabled, ensureGraph],
  );

  const setBandGain = useCallback(
    (index: number, value: number) => {
      const clamped = Math.max(-12, Math.min(12, value));
      ensureGraph();
      setPreset('Custom');
      setGains((prev) => prev.map((g, i) => (i === index ? clamped : g)));
      if (!enabled) setEnabled(true);
    },
    [enabled, ensureGraph],
  );

  const reset = useCallback(() => {
    setPreset('Flat');
    setGains([...EQ_PRESETS.Flat]);
  }, []);

  return useMemo(
    () => ({
      enabled,
      preset,
      gains,
      toggleEnabled,
      selectPreset,
      setBandGain,
      reset,
    }),
    [enabled, preset, gains, toggleEnabled, selectPreset, setBandGain, reset],
  );
}
