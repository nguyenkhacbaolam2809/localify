import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AudioWaveform,
  Clock,
  Disc3,
  Flame,
  FolderOpen,
  Heart,
  Library,
  Plus,
  Search,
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
import { FolderManager } from './components/FolderManager';
import { PlayerBar } from './components/PlayerBar';
import { PlaylistView } from './components/PlaylistView';
import { RightPanel, type RightTab } from './components/RightPanel';
import { SmartPlaylistView } from './components/SmartPlaylistView';
import { VirtualizedTrackList } from './components/VirtualizedTrackList';
import { YouTubeDownloader } from './components/YouTubeDownloader';
import { useAudioPlayer } from './hooks/useAudioPlayer';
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

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>({ kind: 'library' });
  const [tracks, setTracks] = useState<Track[]>([]);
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
  const [refreshSignal, setRefreshSignal] = useState(0);

  const player = useAudioPlayer();
  const eq = useWebAudioEq(player.audioElement, player.isPlaying);

  const libraryItems = useMemo(() => tracks.map((track) => ({ track })), [tracks]);
  const handlePlayFromLibrary = useCallback(
    (track: Track) => player.playTrack(track, tracks),
    [player.playTrack, tracks],
  );
  const handleOpenAddModal = useCallback((track: Track) => setTrackToAdd(track), []);

  const handleToggleFavorite = useCallback(
    async (track: Track) => {
      const res = await fetch(`/api/tracks/${track.id}/favorite`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ favorite: !track.isFavorite }),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { track: Track };
      setTracks((prev) => prev.map((t) => (t.id === data.track.id ? data.track : t)));
      player.updateTrackInQueue(data.track);
      setRefreshSignal((s) => s + 1);
    },
    [player.updateTrackInQueue],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 150);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchTracks = useCallback(async () => {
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
    if (!newPlaylistName.trim()) return;

    const res = await fetch('/api/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newPlaylistName.trim() }),
    });
    if (res.ok) {
      const data = (await res.json()) as { playlist: PlaylistSummary };
      setNewPlaylistName('');
      setCreatingPlaylist(false);
      await fetchCollections();
      setActiveTab({ kind: 'playlist', playlistId: data.playlist.id });
    }
  };

  const handleAddTrackToPlaylist = async (playlistId: number) => {
    if (!trackToAdd) return;
    const res = await fetch(`/api/playlists/${playlistId}/tracks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackIds: [trackToAdd.id] }),
    });
    if (res.ok) {
      setTrackToAdd(null);
      await fetchCollections();
    }
  };

  const navClass = (isActive: boolean) =>
    `flex w-full cursor-pointer items-center gap-2.5 rounded px-2.5 py-1.5 text-left transition-colors duration-150 ease-out ${
      isActive
        ? 'bg-[var(--bg-active)] text-[var(--text-primary)] font-medium'
        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
    }`;

  return (
    <div className="flex h-screen flex-col bg-[var(--bg-shell)] text-[var(--text-primary)]">
      <div className="flex min-h-0 flex-1 gap-2 p-2">
        {/* Left Sidebar */}
        <aside className="flex w-56 shrink-0 flex-col rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
          <div className="mb-4 flex items-center gap-2 px-1">
            <AudioWaveform className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
            <span className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              Localify
            </span>
          </div>

          <nav className="space-y-0.5 text-[13px]" aria-label="Main navigation">
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'library' })}
              className={navClass(activeTab.kind === 'library')}
            >
              <Library className="h-4 w-4" aria-hidden="true" />
              <span>Thư viện</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'artists' })}
              className={navClass(activeTab.kind === 'artists')}
            >
              <Users className="h-4 w-4" aria-hidden="true" />
              <span>Nghệ sĩ</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'albums' })}
              className={navClass(activeTab.kind === 'albums')}
            >
              <Disc3 className="h-4 w-4" aria-hidden="true" />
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
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>Nghe gần đây</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'folders' })}
              className={navClass(activeTab.kind === 'folders')}
            >
              <FolderOpen className="h-4 w-4" aria-hidden="true" />
              <span>Thư mục nhạc</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab({ kind: 'youtube' })}
              className={navClass(activeTab.kind === 'youtube')}
            >
              <Youtube className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              <span>Tải từ YouTube</span>
            </button>
          </nav>

          {/* Smart Playlists Section */}
          <div className="mt-4 border-t border-[var(--border-subtle)] pt-3">
            <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Smart Playlists
            </p>
            <div className="space-y-0.5 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab({ kind: 'smart', smartKind: 'favorites' })}
                className={navClass(
                  activeTab.kind === 'smart' && activeTab.smartKind === 'favorites',
                )}
              >
                <Heart className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Bài hát yêu thích</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab({ kind: 'smart', smartKind: 'most-played' })}
                className={navClass(
                  activeTab.kind === 'smart' && activeTab.smartKind === 'most-played',
                )}
              >
                <Flame className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Nghe nhiều nhất</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab({ kind: 'smart', smartKind: 'recently-added' })}
                className={navClass(
                  activeTab.kind === 'smart' && activeTab.smartKind === 'recently-added',
                )}
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>Mới thêm gần đây</span>
              </button>
            </div>
          </div>

          {/* Playlists Section */}
          <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-[var(--border-subtle)] pt-3">
            <div className="mb-1.5 flex items-center justify-between px-2">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Playlists
              </span>
              <button
                type="button"
                onClick={() => setCreatingPlaylist((v) => !v)}
                aria-label="Tạo playlist mới"
                className="cursor-pointer rounded p-1 text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            {creatingPlaylist && (
              <form onSubmit={handleCreatePlaylist} className="mb-2 flex gap-1.5 px-1">
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder="Tên playlist..."
                  autoFocus
                  className="min-w-0 flex-1 rounded border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="cursor-pointer rounded bg-[var(--accent)] px-2 py-1 text-xs font-semibold text-[var(--on-accent)] transition-colors duration-150 ease-out hover:bg-[var(--accent-hover)]"
                >
                  Tạo
                </button>
              </form>
            )}

            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto text-[13px]">
              {playlists.map((pl) => {
                const isSelected =
                  activeTab.kind === 'playlist' && activeTab.playlistId === pl.id;
                return (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => setActiveTab({ kind: 'playlist', playlistId: pl.id })}
                    className={`flex w-full cursor-pointer items-center justify-between rounded px-2 py-1.5 text-left transition-colors duration-150 ease-out ${
                      isSelected
                        ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="ml-2 shrink-0 tabular-nums text-[11px] text-[var(--text-muted)]">
                      {pl.trackCount}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Main View */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
          {activeTab.kind === 'folders' && (
            <div className="overflow-y-auto">
              <FolderManager
                onFoldersChanged={() => {
                  void fetchTracks();
                  void fetchCollections();
                }}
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
            />
          )}

          {activeTab.kind === 'smart' && (
            <SmartPlaylistView
              kind={activeTab.smartKind}
              currentTrackId={player.currentTrack?.id ?? null}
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
              refreshSignal={refreshSignal}
              onPlayAll={(track, list) => player.playTrack(track, list)}
              onToggleFavorite={(track) => void handleToggleFavorite(track)}
              onPlaylistChanged={() => void fetchCollections()}
              onPlaylistDeleted={() => {
                void fetchCollections();
                setActiveTab({ kind: 'library' });
              }}
            />
          )}

          {activeTab.kind === 'artists' && (
            <section className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
              <h1 className="text-xl font-semibold tracking-tight">
                Nghệ sĩ <span className="tabular-nums text-sm text-[var(--text-muted)]">({artists.length})</span>
              </h1>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {artists.map((a) => (
                  <button
                    key={a.artist}
                    type="button"
                    onClick={() => {
                      setSelectedArtist(a.artist);
                      setSelectedAlbum(null);
                      setActiveTab({ kind: 'library' });
                    }}
                    className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-left transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)]"
                  >
                    <img
                      src={a.coverHash ? `/api/covers/${a.coverHash}` : defaultCover}
                      alt=""
                      className="mb-2.5 aspect-square w-full rounded-full border border-[var(--border-subtle)] bg-[var(--bg-hover)] object-cover"
                    />
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">{a.artist}</p>
                    <p className="mt-0.5 tabular-nums text-xs text-[var(--text-secondary)]">
                      {a.trackCount} bài · {a.albumCount} album
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {activeTab.kind === 'albums' && (
            <section className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
              <h1 className="text-xl font-semibold tracking-tight">
                Album <span className="tabular-nums text-sm text-[var(--text-muted)]">({albums.length})</span>
              </h1>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {albums.map((al) => (
                  <button
                    key={`${al.album}-${al.artist}`}
                    type="button"
                    onClick={() => {
                      setSelectedAlbum(al.album);
                      setSelectedArtist(null);
                      setActiveTab({ kind: 'library' });
                    }}
                    className="cursor-pointer rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-left transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)]"
                  >
                    <img
                      src={al.coverHash ? `/api/covers/${al.coverHash}` : defaultCover}
                      alt=""
                      className="mb-2.5 aspect-square w-full rounded border border-[var(--border-subtle)] bg-[var(--bg-hover)] object-cover"
                    />
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">{al.album}</p>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {al.artist} · <span className="tabular-nums">{al.trackCount}</span> bài
                    </p>
                  </button>
                ))}
              </div>
            </section>
          )}

          {activeTab.kind === 'recent' && (
            <section className="flex min-h-0 flex-1 flex-col gap-3">
              <h1 className="text-xl font-semibold tracking-tight">Nghe gần đây</h1>
              {history.length === 0 ? (
                <p className="text-sm text-[var(--text-secondary)]">Chưa có lịch sử phát nhạc.</p>
              ) : (
                <VirtualizedTrackList
                  items={history
                    .filter((h): h is PlayHistoryItem & { track: Track } => Boolean(h.track))
                    .map((h) => ({ track: h.track }))}
                  currentTrackId={player.currentTrack?.id ?? null}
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
            <section className="flex min-h-0 flex-1 flex-col gap-3">
              {/* Compact Sticky Search & Filter Header */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-xl font-semibold tracking-tight">Thư viện nhạc</h1>
                  <p className="mt-0.5 tabular-nums text-xs text-[var(--text-secondary)]">
                    {totalTracks} bài hát
                    {selectedArtist ? ` · Nghệ sĩ: ${selectedArtist}` : ''}
                    {selectedAlbum ? ` · Album: ${selectedAlbum}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Tìm bài hát, nghệ sĩ, album..."
                      aria-label="Tìm kiếm offline"
                      className="w-56 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] transition-colors duration-150 ease-out focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => setOnlyLrc((v) => !v)}
                    aria-pressed={onlyLrc}
                    className={`cursor-pointer rounded border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ease-out ${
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
                    className="cursor-pointer rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] transition-colors duration-150 ease-out focus:border-[var(--accent)] focus:outline-none"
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
                      className="flex cursor-pointer items-center gap-1 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)]"
                    >
                      <X className="h-3 w-3" aria-hidden="true" /> Bỏ lọc
                    </button>
                  )}
                </div>
              </div>

              {tracks.length === 0 ? (
                <div className="rounded-md border border-dashed border-[var(--border-strong)] p-8 text-center text-sm text-[var(--text-secondary)]">
                  Không có bài hát nào khớp bộ lọc. Hãy thử từ khóa khác hoặc mở tab{' '}
                  <button
                    type="button"
                    onClick={() => setActiveTab({ kind: 'folders' })}
                    className="cursor-pointer font-semibold text-[var(--accent)] hover:underline"
                  >
                    Thư mục nhạc
                  </button>{' '}
                  để quét nhạc từ ổ cứng.
                </div>
              ) : (
                <VirtualizedTrackList
                  items={libraryItems}
                  currentTrackId={player.currentTrack?.id ?? null}
                  onPlay={handlePlayFromLibrary}
                  onToggleFavorite={(track) => void handleToggleFavorite(track)}
                  onAddToPlaylist={handleOpenAddModal}
                />
              )}
            </section>
          )}
        </main>

        {/* Right Panel */}
        <RightPanel
          activeTab={rightTab}
          onTabChange={setRightTab}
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
          onSelectEqPreset={eq.selectPreset}
          onSetBandGain={eq.setBandGain}
          onResetEq={eq.reset}
        />
      </div>

      {/* Add to Playlist Modal */}
      {trackToAdd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Thêm vào Playlist"
        >
          <div className="w-full max-w-sm rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Thêm vào Playlist</h2>
              <button
                type="button"
                onClick={() => setTrackToAdd(null)}
                aria-label="Đóng"
                className="cursor-pointer rounded p-1 text-[var(--text-secondary)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 truncate text-xs text-[var(--text-secondary)]">{trackToAdd.title}</p>

            <div className="mt-3 max-h-60 space-y-1 overflow-y-auto">
              {playlists.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  Chưa có playlist nào. Hãy tạo playlist ở thanh bên trái trước nhé.
                </p>
              ) : (
                playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => void handleAddTrackToPlaylist(pl.id)}
                    className="flex w-full cursor-pointer items-center justify-between rounded px-2.5 py-2 text-left text-sm text-[var(--text-primary)] transition-colors duration-150 ease-out hover:bg-[var(--bg-hover)]"
                  >
                    <span className="truncate">{pl.name}</span>
                    <span className="tabular-nums text-xs text-[var(--text-secondary)]">
                      {pl.trackCount} bài
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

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
        onSelectRightTab={setRightTab}
        onToggleFavorite={(track) => void handleToggleFavorite(track)}
      />
    </div>
  );
}
