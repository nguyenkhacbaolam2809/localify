export interface Folder {
  id: number;
  path: string;
  name: string;
  trackCount: number;
  lastScannedAt: number | null;
  createdAt: number;
}

export interface Track {
  id: number;
  folderId: number;
  filePath: string;
  fileName: string;
  fileSize: number;
  fileMtime: number;
  mimeType: string;
  title: string;
  artist: string;
  album: string;
  albumArtist: string | null;
  genre: string | null;
  year: number | null;
  trackNumber: number | null;
  duration: number;
  bitrate: number | null;
  sampleRate: number | null;
  coverHash: string | null;
  hasLrc: boolean;
  lrcPath: string | null;
  playCount: number;
  lastPlayedAt: number | null;
  isFavorite: boolean;
  favoritedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export type SmartPlaylistKind = 'favorites' | 'most-played' | 'recently-added';

export interface SmartPlaylistResponse {
  kind: SmartPlaylistKind;
  title: string;
  description: string;
  tracks: Track[];
}

export interface Playlist {
  id: number;
  name: string;
  description: string | null;
  coverHash: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface PlaylistSummary extends Playlist {
  trackCount: number;
}

export interface PlaylistTrackItem {
  itemId: number;
  playlistId: number;
  position: number;
  addedAt: number;
  track: Track;
}

export interface PlayHistoryItem {
  id: number;
  trackId: number;
  playedAt: number;
  durationListened: number;
  track?: Track;
}

export interface ArtistSummary {
  artist: string;
  trackCount: number;
  albumCount: number;
  coverHash: string | null;
}

export interface AlbumSummary {
  album: string;
  artist: string;
  year: number | null;
  trackCount: number;
  coverHash: string | null;
}

export interface LyricsLine {
  time: number;
  text: string;
}

export interface LyricsResponse {
  synced: boolean;
  offsetMs: number;
  lines: LyricsLine[];
}

export interface ScanStatus {
  status: 'idle' | 'scanning';
  totalFiles: number;
  processedFiles: number;
  currentFile?: string;
}

export interface ScanResult {
  added: number;
  updated: number;
  removed: number;
}

export interface ApiError {
  error: string;
  code?: string;
}

export interface HealthResponse {
  status: 'ok';
  database: 'connected';
  tables: {
    folders: number;
    tracks: number;
    playlists: number;
  };
  timestamp: number;
}

export interface YtHealthResponse {
  ytDlp: boolean;
  ffmpeg: boolean;
  ytDlpVersion: string | null;
  ready: boolean;
}

export interface YtSearchResult {
  id: string;
  title: string;
  channel: string;
  duration: number;
  thumbnail: string | null;
  url: string;
}

export type YtJobStatus =
  | 'queued'
  | 'downloading'
  | 'processing'
  | 'completed'
  | 'error'
  | 'cancelled';

export interface YtDownloadJob {
  jobId: string;
  url: string;
  title: string;
  status: YtJobStatus;
  progress: number;
  error?: string;
  track?: Track;
}
