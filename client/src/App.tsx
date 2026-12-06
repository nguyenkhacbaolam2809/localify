import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AudioWaveform,
  Clock,
  Disc3,
  Flame,
  FolderOpen,
  Heart,
  Keyboard,
  Library,
  Plus,
  Search,
  SearchX,
  Sparkles,
  Users,
  X,
  Youtube,
} from 'lucide-react';
import type {
  AlbumSummary,
  ArtistSummary,
  PlayHistoryItem,
  PlaylistSummary,
  SmartPlaylistKind,
  Track,
} from '@localify/shared';
import defaultCover from './assets/default-cover.svg';
import { EmptyState, TrackListSkeleton } from './components/EmptyState';
import { FolderManager } from './components/FolderManager';
import { PlayerBar } from './components/PlayerBar';
import { PlaylistView } from './components/PlaylistView';
import { RightPanel, type RightTab } from './components/RightPanel';
import { ShortcutsModal } from './components/ShortcutsModal';
import { SmartPlaylistView } from './components/SmartPlaylistView';
import { ToastContainer } from './components/ToastContainer';
import { VirtualizedTrackList } from './components/VirtualizedTrackList';
import { YouTubeDownloader } from './components/YouTubeDownloader';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useToast } from './hooks/useToast';
import { useWebAudioEq } from './hooks/useWebAudioEq';

type ActiveTab =
  | { kind: 'library' }
  | { kind: 'artists' }
  | { kind: 'albums' }
  | { kind: 'recent' }
  | { kind: 'folders' }
  | { kind: 'youtube' }
  | { kind: 'smart'; smartKind: SmartPlaylistKind }
  | { kind: 'playlist'; playlistId: number };

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>({ kind: 'library' });
  const [tracks, setTracks] = useState<Track[]>([]);
  const [tracksLoading, setTracksLoading] = useState(true);
  const [totalTracks, setTotalTracks] = useState(0);
  const [artists, setArtists] = useState<ArtistSummary[]>([]);
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [history, setHistory] = useState<PlayHistoryItem[]>([]);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null);
  const [selectedAlbum, setSelectedAlbum] = useState<string | null>(null);
  const [onlyLrc, setOnlyLrc] = useState(false);
  const [sortBy, setSortBy] = useState<'title' | 'artist' | 'album' | 'plays' | 'recent'>('title');

  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [trackToAdd, setTrackToAdd] = useState<Track | null>(null);
  const [rightTab, setRightTab] = useState<RightTab>('queue');
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [refreshSignal, setRefreshSignal] = useState(0);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const { toasts, showToast, dismissToast } = useToast(3000);
  const player = useAudioPlayer();
  const eq = useWebAudioEq(player.audioElement, player.isPlaying);

  const libraryItems = useMemo(() => tracks.map((track) => ({ track })), [tracks]);
  const handlePlayFromLibrary = useCallback(
    (track: Track) => {
      if (player.currentTrack?.id === track.id) {
        player.togglePlay();
      } else {
        player.playTrack(track, tracks);
      }
    },
    [player.currentTrack?.id, player.playTrack, player.togglePlay, tracks],
  );
  const handleOpenAddModal = useCallback((track: Track) => setTrackToAdd(track), []);

  const handleToggleFavorite = useCallback(
    async (track: Track) => {
      const res = await fetch(`/api/tracks/${track.id}/favorite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ favorite: !track.isFavorite }),
      });
      if (!res.ok) {
        showToast('Không thể cập nhật trạng thái yêu thích', 'error');
        return;
      }
      const data = (await res.json()) as { track: Track };
      setTracks((prev) => prev.map((t) => (t.id === data.track.id ? data.track : t)));
      player.updateTrackInQueue(data.track);
      setRefreshSignal((s) => s + 1);
    },
    [player.updateTrackInQueue, showToast],
  );

  const handleSelectRightTab = useCallback(
    (tab: RightTab) => {
      if (rightPanelOpen && rightTab === tab) {
        setRightPanelOpen(false);
      } else {
        setRightTab(tab);
        setRightPanelOpen(true);
      }
    },
    [rightPanelOpen, rightTab],
  );

  const handleSelectEqPreset = useCallback(
    (name: string) => {
      eq.selectPreset(name);
      showToast(`Equalizer: ${name}`, 'info');
    },
    [eq.selectPreset, showToast],
  );

  const handleResetEq = useCallback(() => {
    eq.reset();
    showToast('Đã đặt lại Equalizer (Flat)', 'info');
  }, [eq.reset, showToast]);

  // Global keyboard shortcuts
  const shortcutRef = useRef({
    togglePlay: player.togglePlay,
    seek: player.seek,
    setVolume: player.setVolume,
    currentTime: player.currentTime,
    volume: player.volume,
  });
  shortcutRef.current = {
    togglePlay: player.togglePlay,
    seek: player.seek,
    setVolume: player.setVolume,
    currentTime: player.currentTime,
    volume: player.volume,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveTab({ kind: 'library' });
        window.requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
        return;
      }

      if (e.key === 'Escape') {
        setShortcutsOpen(false);
        setTrackToAdd(null);
        return;
      }

      if (isEditableTarget(e.target)) {
        return;
      }

      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        shortcutRef.current.togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        shortcutRef.current.seek(shortcutRef.current.currentTime - 5);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        shortcutRef.current.seek(shortcutRef.current.currentTime + 5);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        shortcutRef.current.setVolume(shortcutRef.current.volume + 0.05);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        shortcutRef.current.setVolume(shortcutRef.current.volume - 0.05);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchTracks = useCallback(async () => {
    setTracksLoading(true);
    try {
      const params = new URLSearchParams({ limit: '2000', sort: sortBy });
      if (debouncedQuery) params.set('q', debouncedQuery);
      if (selectedArtist) params.set('artist', selectedArtist);
      if (selectedAlbum) params.set('album', selectedAlbum);
      if (onlyLrc) params.set('hasLrc', '1');
      if (sortBy === 'plays' || sortBy === 'recent') params.set('order', 'desc');

      const res = await fetch(`/api/tracks?${params.toString()}`);
      if (res.ok) {
        const data = (await res.json()) as { tracks: Track[]; total: number };
        setTracks(data.tracks);
        setTotalTracks(data.total);
      }
    } finally {
      setTracksLoading(false);
    }
  }, [debouncedQuery, selectedArtist, selectedAlbum, onlyLrc, sortBy]);

  const fetchCollections = useCallback(async () => {
    const [artistsRes, albumsRes, playlistsRes, historyRes] = await Promise.all([
      fetch('/api/artists'),
      fetch('/api/albums'),
      fetch('/api/playlists'),
      fetch('/api/history?limit=50'),
    ]);

    if (artistsRes.ok) {
      const d = (await artistsRes.json()) as { artists: ArtistSummary[] };
      setArtists(d.artists);
    }
    if (albumsRes.ok) {
      const d = (await albumsRes.json()) as { albums: AlbumSummary[] };
      setAlbums(d.albums);
    }
    if (playlistsRes.ok) {
      const d = (await playlistsRes.json()) as { playlists: PlaylistSummary[] };
      setPlaylists(d.playlists);
    }
    if (historyRes.ok) {
      const d = (await historyRes.json()) as { history: PlayHistoryItem[] };
      setHistory(d.history);
    }
  }, []);

  useEffect(() => {
    void fetchTracks();
  }, [fetchTracks]);

  useEffect(() => {
    void fetchCollections();
  }, [fetchCollections]);

  const handleCreatePlaylist = async (e: FormEvent) => {
    e.preventDefault();
    const name = newPlaylistName.trim();
    if (!name) return;

    const res = await fetch('/api/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    if (res.ok) {
      const data = (await res.json()) as { playlist: PlaylistSummary };
      setNewPlaylistName('');
      setCreatingPlaylist(false);
      await fetchCollections();
      setActiveTab({ kind: 'playlist', playlistId: data.playlist.id });
      showToast(`Đã tạo playlist "${name}"`, 'success');
    } else {
      showToast('Không thể tạo playlist mới', 'error');
    }
  };

  const handleAddTrackToPlaylist = async (playlist: PlaylistSummary) => {
    if (!trackToAdd) return;
    const res = await fetch(`/api/playlists/${playlist.id}/tracks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackIds: [trackToAdd.id] }),
    });
    if (res.ok) {
      const addedTitle = trackToAdd.title;
      setTrackToAdd(null);
      await fetchCollections();
      setRefreshSignal((s) => s + 1);
      showToast(`Đã thêm "${addedTitle}" vào "${playlist.name}"`, 'success');
    } else {
      showToast('Không thể thêm bài hát vào playlist', 'error');
    }
  };

  const navClass = (isActive: boolean) =>
    `flex w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left text-[15px] transition-all duration-150 ease-out active:scale-95 ${
      isActive
        ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)]'
        : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
    }`;

  const tabAnimationKey =
    activeTab.kind === 'playlist'
      ? `playlist-${activeTab.playlistId}`
      : activeTab.kind === 'smart'
        ? `smart-${activeTab.smartKind}`
        : activeTab.kind;

  const hasActiveFilters = Boolean(
    debouncedQuery || onlyLrc || selectedArtist || selectedAlbum,
  );

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--bg-shell)] text-[var(--text-primary)]">
      <div className="flex min-h-0 flex-1 gap-2 p-2">
        {/* Left Sidebar (Fixed 256px) */}
        <aside className="flex w-64 shrink-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          <div className="mb-6 flex items-center gap-2.5 px-1">
            <AudioWaveform className="h-6 w-6 text-[var(--accent)]" aria-hidden="true" />
            <span className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
              Localify
            </span>
          </div>

          <nav className="flex flex-col gap-2" aria-label="Main navigation">
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'library' })}
              className={navClass(activeTab.kind === 'library')}
            >
              <Library className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Thư viện</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'artists' })}
              className={navClass(activeTab.kind === 'artists')}
            >
              <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nghệ sĩ</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'albums' })}
              className={navClass(activeTab.kind === 'albums')}
            >
              <Disc3 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Album</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab({ kind: 'recent' });
                void fetchCollections();
              }}
              className={navClass(activeTab.kind === 'recent')}
            >
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nghe gần đây</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'folders' })}
              className={navClass(activeTab.kind === 'folders')}
            >
              <FolderOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Thư mục nhạc</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'youtube' })}
              className={navClass(activeTab.kind === 'youtube')}
            >
              <Youtube className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <span>Tải từ YouTube</span>
            </button>
          </nav>

          {/* Smart Playlists Section */}
          <div className="mt-6 border-t border-[var(--border-subtle)] pt-5">
            <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Smart Playlists
            </p>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab({ kind: 'smart', smartKind: 'favorites' })}
                className={navClass(
                  activeTab.kind === 'smart' && activeTab.smartKind === 'favorites',
                )}
              >
                <Heart className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <span>Bài hát yêu thích</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab({ kind: 'smart', smartKind: 'most-played' })}
                className={navClass(
                  activeTab.kind === 'smart' && activeTab.smartKind === 'most-played',
                )}
              >
                <Flame className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <span>Nghe nhiều nhất</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab({ kind: 'smart', smartKind: 'recently-added' })}
                className={navClass(
                  activeTab.kind === 'smart' && activeTab.smartKind === 'recently-added',
                )}
              >
                <Sparkles className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                <span>Mới thêm gần đây</span>
              </button>
            </div>
          </div>

          {/* Playlists Section */}
          <div className="mt-6 flex min-h-0 flex-1 flex-col border-t border-[var(--border-subtle)] pt-5">
            <div className="mb-2 flex items-center justify-between px-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Playlists
              </span>
              <button
                type="button"
                onClick={() => setCreatingPlaylist((v) => !v)}
                aria-label="Tạo playlist mới"
                className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {creatingPlaylist && (
              <form onSubmit={handleCreatePlaylist} className="mb-3 flex gap-2 px-1">
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Tên playlist..."
                  autoFocus
                  className="min-w-0 flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="cursor-pointer rounded bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95"
                >
                  Tạo
                </button>
              </form>
            )}

            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {playlists.map((pl) => {
                const isSelected =
                  activeTab.kind === 'playlist' && activeTab.playlistId === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => setActiveTab({ kind: 'playlist', playlistId: pl.id })}
                    className={`flex w-full cursor-pointer items-center justify-between rounded-md px-3 py-2 text-left text-sm transition-all duration-150 ease-out active:scale-95 ${
                      isSelected
                        ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="ml-2 shrink-0 tabular-nums text-xs text-[var(--text-muted)]">
                      {pl.trackCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Keyboard Shortcuts Button */}
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-3">
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Mở bảng phím tắt"
              className="flex w-full cursor-pointer items-center justify-between rounded-md px-3 py-2 text-sm text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
            >
              <span className="flex items-center gap-2.5">
                <Keyboard className="h-4 w-4" aria-hidden="true" />
                <span>Phím tắt</span>
              </span>
              <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 tabular-nums text-xs font-semibold text-[var(--text-muted)]">
                ?
              </kbd>
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 lg:p-8">
          <div
            key={tabAnimationKey}
            className="animate-section-enter mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col"
          >
            {activeTab.kind === 'folders' && (
              <div className="min-h-0 flex-1 overflow-y-auto pr-1">
                <FolderManager
                  onFoldersChanged={() => {
                    void fetchTracks();
                    void fetchCollections();
                  }}
                  onNotify={showToast}
                />
              </div>
            )}

            {activeTab.kind === 'youtube' && (
              <YouTubeDownloader
                onTrackDownloaded={() => {
                  void fetchTracks();
                  void fetchCollections();
                  setRefreshSignal((s) => s + 1);
                }}
                onPlayTrack={(track) => player.playTrack(track, [track, ...tracks])}
                onNotify={showToast}
              />
            )}

            {activeTab.kind === 'smart' && (
              <SmartPlaylistView
                kind={activeTab.smartKind}
                currentTrackId={player.currentTrack?.id ?? null}
                isPlaying={player.isPlaying}
                refreshSignal={refreshSignal}
                onPlayAll={(track, list) => player.playTrack(track, list)}
                onToggleFavorite={(track) => void handleToggleFavorite(track)}
                onAddToPlaylist={handleOpenAddModal}
              />
            )}

            {activeTab.kind === 'playlist' && (
              <PlaylistView
                playlistId={activeTab.playlistId}
                currentTrackId={player.currentTrack?.id ?? null}
                isPlaying={player.isPlaying}
                refreshSignal={refreshSignal}
                onPlayAll={(track, list) => player.playTrack(track, list)}
                onToggleFavorite={(track) => void handleToggleFavorite(track)}
                onPlaylistChanged={() => void fetchCollections()}
                onPlaylistDeleted={() => {
                  void fetchCollections();
                  setActiveTab({ kind: 'library' });
                }}
                onExploreLibrary={() => setActiveTab({ kind: 'library' })}
                onNotify={showToast}
              />
            )}

            {activeTab.kind === 'artists' && (
              <section className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pr-1">
                <header>
                  <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                    Nghệ sĩ
                  </h1>
                  <p className="mt-1 tabular-nums text-sm text-[var(--text-secondary)]">
                    {artists.length} nghệ sĩ trong thư viện
                  </p>
                </header>
                {artists.length === 0 ? (
                  <EmptyState
                    icon={Users}
                    title="Chưa có dữ liệu nghệ sĩ"
                    description="Hãy thêm thư mục nhạc để Localify đọc thẻ metadata nghệ sĩ."
                    actions={
                      <button
                        type="button"
                        onClick={() => setActiveTab({ kind: 'folders' })}
                        className="cursor-pointer rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95"
                      >
                        Chọn thư mục nhạc
                      </button>
                    }
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                    {artists.map((a) => (
                      <button
                        key={a.artist}
                        type="button"
                        onClick={() => {
                          setSelectedArtist(a.artist);
                          setSelectedAlbum(null);
                          setActiveTab({ kind: 'library' });
                        }}
                        className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--bg-hover)] active:scale-95"
                      >
                        <img
                          src={a.coverHash ? `/api/covers/${a.coverHash}` : defaultCover}
                          alt=""
                          className="mb-3 aspect-square w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-hover)] object-cover"
                        />
                        <p className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
                          {a.artist}
                        </p>
                        <p className="mt-1 tabular-nums text-sm text-[var(--text-secondary)]">
                          {a.trackCount} bài · {a.albumCount} album
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab.kind === 'albums' && (
              <section className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto pr-1">
                <header>
                  <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                    Album
                  </h1>
                  <p className="mt-1 tabular-nums text-sm text-[var(--text-secondary)]">
                    {albums.length} album đã quét
                  </p>
                </header>
                {albums.length === 0 ? (
                  <EmptyState
                    icon={Disc3}
                    title="Chưa có dữ liệu album"
                    description="Hãy quét thư mục chứa nhạc trên máy để nhóm các bài hát theo album."
                    actions={
                      <button
                        type="button"
                        onClick={() => setActiveTab({ kind: 'folders' })}
                        className="cursor-pointer rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95"
                      >
                        Chọn thư mục nhạc
                      </button>
                    }
                  />
                ) : (
                  <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:grid-cols-4">
                    {albums.map((al) => (
                      <button
                        key={`${al.album}-${al.artist}`}
                        type="button"
                        onClick={() => {
                          setSelectedAlbum(al.album);
                          setSelectedArtist(null);
                          setActiveTab({ kind: 'library' });
                        }}
                        className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all duration-200 ease-out hover:-translate-y-0.5 hover:bg-[var(--bg-hover)] active:scale-95"
                      >
                        <img
                          src={al.coverHash ? `/api/covers/${al.coverHash}` : defaultCover}
                          alt=""
                          className="mb-3 aspect-square w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-hover)] object-cover"
                        />
                        <p className="truncate text-[15px] font-semibold text-[var(--text-primary)]">
                          {al.album}
                        </p>
                        <p className="mt-1 truncate text-sm text-[var(--text-secondary)]">
                          {al.artist} · <span className="tabular-nums">{al.trackCount}</span> bài
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {activeTab.kind === 'recent' && (
              <section className="flex min-h-0 flex-1 flex-col gap-6">
                <header>
                  <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                    Nghe gần đây
                  </h1>
                  <p className="mt-1 text-sm text-[var(--text-secondary)]">
                    Các bài hát bạn vừa phát gần nhất
                  </p>
                </header>
                {history.length === 0 ? (
                  <EmptyState
                    icon={Clock}
                    title="Chưa có lịch sử phát nhạc"
                    description="Những bài hát bạn phát trong thư viện sẽ được lưu lại tại đây."
                    actions={
                      <button
                        type="button"
                        onClick={() => setActiveTab({ kind: 'library' })}
                        className="cursor-pointer rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95"
                      >
                        Mở Thư viện
                      </button>
                    }
                  />
                ) : (
                  <VirtualizedTrackList
                    items={history
                      .filter((h): h is PlayHistoryItem & { track: Track } => Boolean(h.track))
                      .map((h) => ({ track: h.track }))}
                    currentTrackId={player.currentTrack?.id ?? null}
                    isPlaying={player.isPlaying}
                    onPlay={(track) =>
                      player.playTrack(
                        track,
                        history.map((h) => h.track).filter((t): t is Track => Boolean(t)),
                      )
                    }
                    onToggleFavorite={(track) => void handleToggleFavorite(track)}
                    onAddToPlaylist={(track) => setTrackToAdd(track)}
                  />
                )}
              </section>
            )}

            {activeTab.kind === 'library' && (
              <section className="flex min-h-0 flex-1 flex-col gap-6">
                <header className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                      Thư viện nhạc
                    </h1>
                    <p className="mt-1 tabular-nums text-sm text-[var(--text-secondary)]">
                      {totalTracks} bài hát
                      {selectedArtist ? ` · Nghệ sĩ: ${selectedArtist}` : ''}
                      {selectedAlbum ? ` · Album: ${selectedAlbum}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      <input
                        ref={searchInputRef}
                        type="search"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        placeholder="Tìm bài hát, nghệ sĩ, album... (Ctrl+K)"
                        aria-label="Tìm kiếm offline"
                        className="w-64 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors duration-150 ease-out focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => setOnlyLrc((v) => !v)}
                      aria-pressed={onlyLrc}
                      className={`cursor-pointer rounded-md border px-3 py-2 text-sm font-medium transition-all duration-150 ease-out active:scale-95 ${
                        onlyLrc
                          ? 'border-[var(--accent)] bg-[var(--accent-tint)] text-[var(--accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      Có lời .LRC
                    </button>

                    <select
                      aria-label="Sắp xếp theo"
                      value={sortBy}
                      onChange={(e) =>
                        setSortBy(
                          e.target.value as 'title' | 'artist' | 'album' | 'plays' | 'recent',
                        )
                      }
                      className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] transition-colors duration-150 ease-out focus:border-[var(--accent)] focus:outline-none"
                    >
                      <option value="title">Tên bài hát</option>
                      <option value="artist">Nghệ sĩ</option>
                      <option value="album">Album</option>
                      <option value="plays">Nghe nhiều nhất</option>
                      <option value="recent">Mới thêm</option>
                    </select>

                    {(selectedArtist || selectedAlbum) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedArtist(null);
                          setSelectedAlbum(null);
                        }}
                        className="flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" /> Bỏ lọc
                      </button>
                    )}
                  </div>
                </header>

                {tracksLoading && tracks.length === 0 ? (
                  <TrackListSkeleton rows={7} />
                ) : tracks.length === 0 ? (
                  hasActiveFilters ? (
                    <EmptyState
                      icon={SearchX}
                      title="Không tìm thấy kết quả phù hợp"
                      description={`Không có bài hát nào khớp với bộ lọc hiện tại${debouncedQuery ? ` ("${debouncedQuery}")` : ''}.`}
                      actions={
                        <button
                          type="button"
                          onClick={() => {
                            setSearchInput('');
                            setDebouncedQuery('');
                            setOnlyLrc(false);
                            setSelectedArtist(null);
                            setSelectedAlbum(null);
                          }}
                          className="cursor-pointer rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95"
                        >
                          Xóa bộ lọc & tìm kiếm
                        </button>
                      }
                    />
                  ) : (
                    <EmptyState
                      icon={Library}
                      title="Thư viện nhạc đang trống"
                      description="Chọn thư mục chứa nhạc trên máy tính để quét metadata offline, hoặc tải MP3 trực tiếp từ YouTube."
                      actions={
                        <>
                          <button
                            type="button"
                            onClick={() => setActiveTab({ kind: 'folders' })}
                            className="flex cursor-pointer items-center gap-2 rounded-md bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] transition-all duration-150 ease-out hover:bg-[var(--accent-hover)] active:scale-95"
                          >
                            <FolderOpen className="h-4 w-4" aria-hidden="true" />
                            <span>Chọn thư mục nhạc</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setActiveTab({ kind: 'youtube' })}
                            className="flex cursor-pointer items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2 text-sm font-semibold text-[var(--text-primary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95"
                          >
                            <Youtube className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                            <span>Tải từ YouTube</span>
                          </button>
                        </>
                      }
                    />
                  )
                ) : (
                  <VirtualizedTrackList
                    items={libraryItems}
                    currentTrackId={player.currentTrack?.id ?? null}
                    isPlaying={player.isPlaying}
                    onPlay={handlePlayFromLibrary}
                    onToggleFavorite={(track) => void handleToggleFavorite(track)}
                    onAddToPlaylist={handleOpenAddModal}
                  />
                )}
              </section>
            )}
          </div>
        </main>

        {/* Collapsible Right Panel */}
        <RightPanel
          isOpen={rightPanelOpen}
          activeTab={rightTab}
          onTabChange={setRightTab}
          onClose={() => setRightPanelOpen(false)}
          queue={player.queue}
          currentIndex={player.currentIndex}
          currentTrack={player.currentTrack}
          currentTime={player.currentTime}
          onJumpToQueueIndex={player.jumpToQueueIndex}
          onSeek={player.seek}
          eqEnabled={eq.enabled}
          eqPreset={eq.preset}
          eqGains={eq.gains}
          onToggleEq={eq.toggleEnabled}
          onSelectEqPreset={handleSelectEqPreset}
          onSetBandGain={eq.setBandGain}
          onResetEq={handleResetEq}
        />
      </div>

      {/* Add to Playlist Modal */}
      {trackToAdd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Thêm vào Playlist"
          onClick={() => setTrackToAdd(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="animate-modal-enter w-full max-w-sm rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                Thêm vào Playlist
              </h2>
              <button
                type="button"
                onClick={() => setTrackToAdd(null)}
                aria-label="Đóng"
                className="cursor-pointer rounded p-1.5 text-[var(--text-secondary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 truncate text-sm text-[var(--text-secondary)]">{trackToAdd.title}</p>

            <div className="mt-4 max-h-64 space-y-1.5 overflow-y-auto">
              {playlists.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">
                  Chưa có playlist nào. Hãy tạo playlist ở thanh bên trái trước nhé.
                </p>
              ) : (
                playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => void handleAddTrackToPlaylist(pl)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-md px-3 py-2.5 text-left text-[15px] text-[var(--text-primary)] transition-all duration-150 ease-out hover:bg-[var(--bg-hover)] active:scale-95"
                  >
                    <span className="truncate font-medium">{pl.name}</span>
                    <span className="tabular-nums text-sm text-[var(--text-secondary)]">
                      {pl.trackCount} bài
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Help Modal */}
      <ShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      {/* Toast Notifications (above Player Bar) */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Fixed Bottom Player Bar */}
      <PlayerBar
        track={player.currentTrack}
        isPlaying={player.isPlaying}
        currentTime={player.currentTime}
        duration={player.duration}
        volume={player.volume}
        isMuted={player.isMuted}
        shuffle={player.shuffle}
        repeat={player.repeat}
        playbackRate={player.playbackRate}
        sleepSecondsLeft={player.sleepSecondsLeft}
        sleepOnTrackEnd={player.sleepOnTrackEnd}
        eqEnabled={eq.enabled}
        rightTab={rightTab}
        rightPanelOpen={rightPanelOpen}
        onTogglePlay={player.togglePlay}
        onNext={player.next}
        onPrev={player.prev}
        onSeek={player.seek}
        onVolumeChange={player.setVolume}
        onToggleMute={player.toggleMute}
        onToggleShuffle={player.toggleShuffle}
        onCycleRepeat={player.cycleRepeat}
        onPlaybackRateChange={player.setPlaybackRate}
        onStartSleepTimer={player.startSleepTimer}
        onCancelSleepTimer={player.cancelSleepTimer}
        onSelectRightTab={handleSelectRightTab}
        onToggleFavorite={(track) => void handleToggleFavorite(track)}
      />
    </div>
  );
}
