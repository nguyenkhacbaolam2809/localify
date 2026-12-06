import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Track } from '@localify/shared';
import { createShuffledOrder } from '../utils/shuffle';

export type RepeatMode = 'off' | 'all' | 'one';

export interface AudioProgress {
  currentTime: number;
  duration: number;
}

const VOLUME_KEY = 'localify:volume';
const MUTED_KEY = 'localify:muted';
const PLAYBACK_RATE_KEY = 'localify:playbackRate';
const FADE_DURATION_MS = 2500;
const FADE_STEPS = 25;

function readStoredVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return 0.8;
}

function readStoredMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

function readStoredPlaybackRate(): number {
  try {
    const raw = localStorage.getItem(PLAYBACK_RATE_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 2) {
        return Number(parsed.toFixed(2));
      }
    }
  } catch {
    // Ignore storage errors
  }
  return 1;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function useAudioProgress(
  subscribe: (listener: () => void) => () => void,
  getSnapshot: () => AudioProgress,
): AudioProgress {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolumeState] = useState<number>(readStoredVolume);
  const [isMuted, setIsMuted] = useState<boolean>(readStoredMuted);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [playbackRate, setPlaybackRateState] = useState<number>(readStoredPlaybackRate);
  const [sleepSecondsLeft, setSleepSecondsLeft] = useState<number | null>(null);
  const [sleepOnTrackEnd, setSleepOnTrackEnd] = useState(false);

  const progressRef = useRef<AudioProgress>({ currentTime: 0, duration: 0 });
  const progressListenersRef = useRef<Set<() => void>>(new Set());
  const shuffleOrderRef = useRef<number[]>([]);
  const shuffleCursorRef = useRef<number>(0);
  const fadeIntervalRef = useRef<number | null>(null);

  const stateRef = useRef({
    queue,
    currentIndex,
    shuffle,
    repeat,
    sleepOnTrackEnd,
    volume,
    isMuted,
    playbackRate,
  });

  useEffect(() => {
    stateRef.current = {
      queue,
      currentIndex,
      shuffle,
      repeat,
      sleepOnTrackEnd,
      volume,
      isMuted,
      playbackRate,
    };
  }, [queue, currentIndex, shuffle, repeat, sleepOnTrackEnd, volume, isMuted, playbackRate]);

  const currentTrack = currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const publishProgress = useCallback((nextTime: number, nextDuration: number) => {
    const prev = progressRef.current;
    if (prev.currentTime === nextTime && prev.duration === nextDuration) return;
    progressRef.current = { currentTime: nextTime, duration: nextDuration };
    for (const listener of progressListenersRef.current) {
      listener();
    }
  }, []);

  const subscribeProgress = useCallback((listener: () => void) => {
    progressListenersRef.current.add(listener);
    return () => {
      progressListenersRef.current.delete(listener);
    };
  }, []);

  const getProgressSnapshot = useCallback(() => progressRef.current, []);

  const getCurrentTime = useCallback(
    () => audioRef.current?.currentTime ?? progressRef.current.currentTime,
    [],
  );

  const cancelFadeOut = useCallback(() => {
    if (fadeIntervalRef.current !== null) {
      window.clearInterval(fadeIntervalRef.current);
      fadeIntervalRef.current = null;
      if (audioRef.current) {
        audioRef.current.volume = stateRef.current.volume;
      }
    }
  }, []);

  const startFadeOutAndPause = useCallback(() => {
    cancelFadeOut();
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.volume = stateRef.current.volume;
      return;
    }

    const startVol = audio.volume;
    if (startVol <= 0) {
      audio.pause();
      audio.volume = stateRef.current.volume;
      return;
    }

    let step = 0;
    const stepMs = Math.max(50, Math.round(FADE_DURATION_MS / FADE_STEPS));
    fadeIntervalRef.current = window.setInterval(() => {
      step += 1;
      const ratio = Math.max(0, 1 - step / FADE_STEPS);
      audio.volume = startVol * ratio;
      if (step >= FADE_STEPS) {
        if (fadeIntervalRef.current !== null) {
          window.clearInterval(fadeIntervalRef.current);
          fadeIntervalRef.current = null;
        }
        audio.pause();
        audio.volume = stateRef.current.volume;
      }
    }, stepMs);
  }, [cancelFadeOut]);

  const recordHistory = useCallback((trackId: number, durationListened = 0) => {
    void fetch('/api/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackId, durationListened }),
    }).catch(() => {
      // Non-critical telemetry
    });
  }, []);

  const loadAndPlayIndex = useCallback(
    (index: number, trackList: Track[]) => {
      const audio = audioRef.current;
      const target = trackList[index];
      if (!audio || !target) return;

      cancelFadeOut();
      setCurrentIndex(index);
      publishProgress(0, target.duration || 0);
      audio.src = `/api/stream/${target.id}`;
      audio.load();
      void audio
        .play()
        .then(() => {
          setIsPlaying(true);
          recordHistory(target.id, 0);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    },
    [cancelFadeOut, publishProgress, recordHistory],
  );

  const next = useCallback(() => {
    const { queue: q, currentIndex: idx, shuffle: isShuffled, repeat: rep } = stateRef.current;
    if (q.length === 0) return;

    if (isShuffled) {
      if (q.length === 1) {
        if (rep === 'all') {
          loadAndPlayIndex(0, q);
        } else {
          setIsPlaying(false);
        }
        return;
      }

      if (shuffleOrderRef.current.length !== q.length) {
        shuffleOrderRef.current = createShuffledOrder(q.length, idx);
        shuffleCursorRef.current = 0;
      }

      const nextCursor = shuffleCursorRef.current + 1;
      if (nextCursor < shuffleOrderRef.current.length) {
        shuffleCursorRef.current = nextCursor;
        loadAndPlayIndex(shuffleOrderRef.current[nextCursor], q);
        return;
      }

      if (rep === 'all') {
        const reshuffled = createShuffledOrder(q.length, -1, idx);
        shuffleOrderRef.current = reshuffled;
        shuffleCursorRef.current = 0;
        loadAndPlayIndex(reshuffled[0], q);
        return;
      }

      setIsPlaying(false);
      return;
    }

    const nextIdx = idx + 1;
    if (nextIdx < q.length) {
      loadAndPlayIndex(nextIdx, q);
    } else if (rep === 'all') {
      loadAndPlayIndex(0, q);
    } else {
      setIsPlaying(false);
    }
  }, [loadAndPlayIndex]);

  const prev = useCallback(() => {
    const audio = audioRef.current;
    const { queue: q, currentIndex: idx, shuffle: isShuffled, repeat: rep } = stateRef.current;
    if (q.length === 0) return;

    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      publishProgress(0, progressRef.current.duration);
      return;
    }

    if (isShuffled && q.length > 1) {
      if (shuffleOrderRef.current.length !== q.length) {
        shuffleOrderRef.current = createShuffledOrder(q.length, idx);
        shuffleCursorRef.current = 0;
      }
      const prevCursor = shuffleCursorRef.current - 1;
      if (prevCursor >= 0) {
        shuffleCursorRef.current = prevCursor;
        loadAndPlayIndex(shuffleOrderRef.current[prevCursor], q);
        return;
      }
      if (rep === 'all') {
        const wrapCursor = shuffleOrderRef.current.length - 1;
        shuffleCursorRef.current = wrapCursor;
        loadAndPlayIndex(shuffleOrderRef.current[wrapCursor], q);
        return;
      }
      if (audio) {
        audio.currentTime = 0;
        publishProgress(0, progressRef.current.duration);
      }
      return;
    }

    const prevIdx = idx - 1;
    if (prevIdx >= 0) {
      loadAndPlayIndex(prevIdx, q);
    } else if (rep === 'all') {
      loadAndPlayIndex(q.length - 1, q);
    } else if (audio) {
      audio.currentTime = 0;
      publishProgress(0, progressRef.current.duration);
    }
  }, [loadAndPlayIndex, publishProgress]);

  // Create and manage HTMLAudioElement lifecycle once
  useEffect(() => {
    if (typeof Audio === 'undefined') return;
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'metadata';
    audio.volume = stateRef.current.volume;
    audio.muted = stateRef.current.isMuted;
    audio.playbackRate = stateRef.current.playbackRate;
    audio.preservesPitch = true;
    audioRef.current = audio;

    const onTimeUpdate = () => {
      publishProgress(audio.currentTime, progressRef.current.duration);
    };
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        publishProgress(audio.currentTime, audio.duration);
      }
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onEnded = () => {
      if (stateRef.current.sleepOnTrackEnd) {
        setSleepOnTrackEnd(false);
        setIsPlaying(false);
        return;
      }
      if (stateRef.current.repeat === 'one') {
        audio.currentTime = 0;
        void audio.play();
      } else {
        next();
      }
    };

    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('loadedmetadata', onLoadedMetadata);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    return () => {
      if (fadeIntervalRef.current !== null) {
        window.clearInterval(fadeIntervalRef.current);
        fadeIntervalRef.current = null;
      }
      audio.pause();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.src = '';
      if (audioRef.current === audio) {
        audioRef.current = null;
      }
    };
  }, [next, publishProgress]);

  // Sync audio element properties cleanly
  useEffect(() => {
    const audio = audioRef.current;
    if (audio && fadeIntervalRef.current === null) {
      audio.volume = volume;
    }
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.muted = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = playbackRate;
      audio.preservesPitch = true;
    }
  }, [playbackRate]);

  const playTrack = useCallback(
    (track: Track, list?: Track[]) => {
      const nextQueue = list && list.length > 0 ? list : [track];
      const foundIdx = nextQueue.findIndex((t) => t.id === track.id);
      const targetIdx = foundIdx >= 0 ? foundIdx : 0;

      setQueue(nextQueue);
      if (stateRef.current.shuffle) {
        shuffleOrderRef.current = createShuffledOrder(nextQueue.length, targetIdx);
        shuffleCursorRef.current = 0;
      } else {
        shuffleOrderRef.current = [];
        shuffleCursorRef.current = 0;
      }
      loadAndPlayIndex(targetIdx, nextQueue);
    },
    [loadAndPlayIndex],
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    cancelFadeOut();
    if (audio.paused) {
      void audio.play();
    } else {
      audio.pause();
    }
  }, [cancelFadeOut, currentTrack]);

  const seek = useCallback(
    (time: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const maxDur = Number.isFinite(audio.duration)
        ? audio.duration
        : progressRef.current.duration;
      const clamped = Math.max(0, Math.min(time, maxDur > 0 ? maxDur : time));
      audio.currentTime = clamped;
      publishProgress(clamped, progressRef.current.duration);
    },
    [publishProgress],
  );

  const setVolume = useCallback(
    (nextVolume: number) => {
      cancelFadeOut();
      const clamped = Math.max(0, Math.min(1, nextVolume));
      setVolumeState(clamped);
      setIsMuted(clamped === 0);
      if (audioRef.current) {
        audioRef.current.volume = clamped;
        audioRef.current.muted = clamped === 0;
      }
      try {
        localStorage.setItem(VOLUME_KEY, String(clamped));
        localStorage.setItem(MUTED_KEY, String(clamped === 0));
      } catch {
        // Ignore storage errors
      }
    },
    [cancelFadeOut],
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prevMuted) => {
      const nextMuted = !prevMuted;
      if (audioRef.current) {
        audioRef.current.muted = nextMuted;
      }
      try {
        localStorage.setItem(MUTED_KEY, String(nextMuted));
      } catch {
        // Ignore
      }
      return nextMuted;
    });
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prevShuffle) => {
      const nextShuffle = !prevShuffle;
      if (nextShuffle) {
        const { queue: q, currentIndex: idx } = stateRef.current;
        shuffleOrderRef.current = createShuffledOrder(q.length, idx);
        shuffleCursorRef.current = 0;
      } else {
        shuffleOrderRef.current = [];
        shuffleCursorRef.current = 0;
      }
      return nextShuffle;
    });
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const setPlaybackRate = useCallback((rate: number) => {
    const clamped = Math.max(0.5, Math.min(2, Number(rate.toFixed(2))));
    setPlaybackRateState(clamped);
    if (audioRef.current) {
      audioRef.current.playbackRate = clamped;
      audioRef.current.preservesPitch = true;
    }
    try {
      localStorage.setItem(PLAYBACK_RATE_KEY, String(clamped));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const jumpToQueueIndex = useCallback(
    (index: number) => {
      const q = stateRef.current.queue;
      if (index >= 0 && index < q.length) {
        if (stateRef.current.shuffle) {
          const existingPos = shuffleOrderRef.current.indexOf(index);
          if (existingPos >= 0) {
            shuffleCursorRef.current = existingPos;
          } else {
            shuffleOrderRef.current = createShuffledOrder(q.length, index);
            shuffleCursorRef.current = 0;
          }
        }
        loadAndPlayIndex(index, q);
      }
    },
    [loadAndPlayIndex],
  );

  const startSleepTimer = useCallback(
    (minutes: number | 'end') => {
      cancelFadeOut();
      if (minutes === 'end') {
        setSleepSecondsLeft(null);
        setSleepOnTrackEnd(true);
        return;
      }
      setSleepOnTrackEnd(false);
      setSleepSecondsLeft(Math.max(1, Math.round(minutes * 60)));
    },
    [cancelFadeOut],
  );

  const cancelSleepTimer = useCallback(() => {
    cancelFadeOut();
    setSleepSecondsLeft(null);
    setSleepOnTrackEnd(false);
  }, [cancelFadeOut]);

  const updateTrackInQueue = useCallback((updated: Track) => {
    setQueue((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }, []);

  // Sleep countdown tick with smooth fade-out when timer expires
  useEffect(() => {
    if (sleepSecondsLeft === null) return;

    const timer = window.setTimeout(() => {
      if (sleepSecondsLeft <= 1) {
        setSleepSecondsLeft(null);
        startFadeOutAndPause();
      } else {
        setSleepSecondsLeft((prev) => (prev !== null && prev > 1 ? prev - 1 : null));
      }
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [sleepSecondsLeft, startFadeOutAndPause]);

  return useMemo(
    () => ({
      audioRef,
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      volume,
      isMuted,
      shuffle,
      repeat,
      playbackRate,
      sleepSecondsLeft,
      sleepOnTrackEnd,
      subscribeProgress,
      getProgressSnapshot,
      getCurrentTime,
      playTrack,
      togglePlay,
      seek,
      next,
      prev,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      setPlaybackRate,
      jumpToQueueIndex,
      startSleepTimer,
      cancelSleepTimer,
      updateTrackInQueue,
    }),
    [
      queue,
      currentIndex,
      currentTrack,
      isPlaying,
      volume,
      isMuted,
      shuffle,
      repeat,
      playbackRate,
      sleepSecondsLeft,
      sleepOnTrackEnd,
      subscribeProgress,
      getProgressSnapshot,
      getCurrentTime,
      playTrack,
      togglePlay,
      seek,
      next,
      prev,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      setPlaybackRate,
      jumpToQueueIndex,
      startSleepTimer,
      cancelSleepTimer,
      updateTrackInQueue,
    ],
  );
}
