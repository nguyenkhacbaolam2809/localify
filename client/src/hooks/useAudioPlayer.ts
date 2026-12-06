import { useCallback, useEffect, useRef, useState } from 'react';
import type { Track } from '@localify/shared';

export type RepeatMode = 'off' | 'all' | 'one';

const VOLUME_KEY = 'localify:volume';
const MUTED_KEY = 'localify:muted';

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

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function useAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioElement, setAudioElement] = useState<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState<number>(readStoredVolume);
  const [isMuted, setIsMuted] = useState<boolean>(readStoredMuted);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('off');
  const [playbackRate, setPlaybackRateState] = useState<number>(1);
  const [sleepSecondsLeft, setSleepSecondsLeft] = useState<number | null>(null);
  const [sleepOnTrackEnd, setSleepOnTrackEnd] = useState(false);

  const currentTrack = currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  // Keep latest state in refs for event listeners
  const stateRef = useRef({ queue, currentIndex, shuffle, repeat, sleepOnTrackEnd });
  stateRef.current = { queue, currentIndex, shuffle, repeat, sleepOnTrackEnd };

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

      setCurrentIndex(index);
      setCurrentTime(0);
      setDuration(target.duration || 0);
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
    [recordHistory],
  );

  const next = useCallback(() => {
    const { queue: q, currentIndex: idx, shuffle: isShuffled, repeat: rep } = stateRef.current;
    if (q.length === 0) return;

    if (isShuffled && q.length > 1) {
      let nextIdx = idx;
      while (nextIdx === idx) {
        nextIdx = Math.floor(Math.random() * q.length);
      }
      loadAndPlayIndex(nextIdx, q);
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
    const { queue: q, currentIndex: idx, repeat: rep } = stateRef.current;
    if (q.length === 0) return;

    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0;
      setCurrentTime(0);
      return;
    }

    const prevIdx = idx - 1;
    if (prevIdx >= 0) {
      loadAndPlayIndex(prevIdx, q);
    } else if (rep === 'all') {
      loadAndPlayIndex(q.length - 1, q);
    } else if (audio) {
      audio.currentTime = 0;
      setCurrentTime(0);
    }
  }, [loadAndPlayIndex]);

  useEffect(() => {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'metadata';
    audio.volume = volume;
    audio.muted = isMuted;
    audio.playbackRate = playbackRate;
    audio.preservesPitch = true;
    audioRef.current = audio;
    setAudioElement(audio);

    const onTimeUpdate = () => setCurrentTime(audio.currentTime);
    const onLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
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
      audio.pause();
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('loadedmetadata', onLoadedMetadata);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
      audio.src = '';
    };
  }, [next]);

  const playTrack = useCallback(
    (track: Track, list?: Track[]) => {
      const nextQueue = list && list.length > 0 ? list : [track];
      setQueue(nextQueue);
      const idx = nextQueue.findIndex((t) => t.id === track.id);
      loadAndPlayIndex(idx >= 0 ? idx : 0, nextQueue);
    },
    [loadAndPlayIndex],
  );

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;
    if (audio.paused) {
      void audio.play();
    } else {
      audio.pause();
    }
  }, [currentTrack]);

  const seek = useCallback((time: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const clamped = Math.max(0, Math.min(time, Number.isFinite(audio.duration) ? audio.duration : time));
    audio.currentTime = clamped;
    setCurrentTime(clamped);
  }, []);

  const setVolume = useCallback((nextVolume: number) => {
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
  }, []);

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
    setShuffle((prev) => !prev);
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
  }, []);

  const jumpToQueueIndex = useCallback(
    (index: number) => {
      if (index >= 0 && index < queue.length) {
        loadAndPlayIndex(index, queue);
      }
    },
    [loadAndPlayIndex, queue],
  );

  const startSleepTimer = useCallback((minutes: number | 'end') => {
    if (minutes === 'end') {
      setSleepSecondsLeft(null);
      setSleepOnTrackEnd(true);
      return;
    }
    setSleepOnTrackEnd(false);
    setSleepSecondsLeft(Math.max(1, Math.round(minutes * 60)));
  }, []);

  const cancelSleepTimer = useCallback(() => {
    setSleepSecondsLeft(null);
    setSleepOnTrackEnd(false);
  }, []);

  const updateTrackInQueue = useCallback((updated: Track) => {
    setQueue((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }, []);

  useEffect(() => {
    if (sleepSecondsLeft === null) return;
    if (sleepSecondsLeft <= 0) {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        audio.pause();
      }
      setSleepSecondsLeft(null);
      return;
    }

    const timer = window.setTimeout(() => {
      setSleepSecondsLeft((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [sleepSecondsLeft]);

  return {
    audioElement,
    queue,
    currentIndex,
    currentTrack,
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
  };
}
