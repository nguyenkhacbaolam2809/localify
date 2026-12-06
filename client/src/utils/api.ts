import type {
  AlbumSummary,
  ArtistSummary,
  Folder,
  LyricsLine,
  LyricsResponse,
  PlayHistoryItem,
  Playlist,
  PlaylistSummary,
  PlaylistTrackItem,
  ScanResult,
  ScanStatus,
  SmartPlaylistResponse,
  Track,
  YtDownloadJob,
  YtHealthResponse,
  YtSearchResult,
} from '@localify/shared';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || typeof value === 'number';
}

export function isTrack(value: unknown): value is Track {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === 'number' &&
    typeof value.folderId === 'number' &&
    typeof value.filePath === 'string' &&
    typeof value.fileName === 'string' &&
    typeof value.mimeType === 'string' &&
    typeof value.title === 'string' &&
    typeof value.artist === 'string' &&
    typeof value.album === 'string' &&
    typeof value.duration === 'number' &&
    typeof value.hasLrc === 'boolean' &&
    typeof value.isFavorite === 'boolean' &&
    typeof value.playCount === 'number' &&
    isNullableString(value.coverHash)
  );
}

export function isTracksListPayload(value: unknown): value is { tracks: Track[]; total: number } {
  return (
    isRecord(value) &&
    Array.isArray(value.tracks) &&
    value.tracks.every(isTrack) &&
    typeof value.total === 'number'
  );
}

export function isTrackPayload(value: unknown): value is { track: Track } {
  return isRecord(value) && isTrack(value.track);
}

export function isArtistSummary(value: unknown): value is ArtistSummary {
  return (
    isRecord(value) &&
    typeof value.artist === 'string' &&
    typeof value.trackCount === 'number' &&
    typeof value.albumCount === 'number' &&
    isNullableString(value.coverHash)
  );
}

export function isArtistsPayload(value: unknown): value is { artists: ArtistSummary[] } {
  return isRecord(value) && Array.isArray(value.artists) && value.artists.every(isArtistSummary);
}

export function isAlbumSummary(value: unknown): value is AlbumSummary {
  return (
    isRecord(value) &&
    typeof value.album === 'string' &&
    typeof value.artist === 'string' &&
    isNullableNumber(value.year) &&
    typeof value.trackCount === 'number' &&
    isNullableString(value.coverHash)
  );
}

export function isAlbumsPayload(value: unknown): value is { albums: AlbumSummary[] } {
  return isRecord(value) && Array.isArray(value.albums) && value.albums.every(isAlbumSummary);
}

export function isPlaylist(value: unknown): value is Playlist {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.name === 'string' &&
    isNullableString(value.description) &&
    isNullableString(value.coverHash) &&
    typeof value.createdAt === 'number' &&
    typeof value.updatedAt === 'number'
  );
}

export function isPlaylistSummary(value: unknown): value is PlaylistSummary {
  return isPlaylist(value) && isRecord(value) && typeof value.trackCount === 'number';
}

export function isPlaylistsPayload(value: unknown): value is { playlists: PlaylistSummary[] } {
  return (
    isRecord(value) &&
    Array.isArray(value.playlists) &&
    value.playlists.every(isPlaylistSummary)
  );
}

export function isPlaylistPayload(value: unknown): value is { playlist: Playlist } {
  return isRecord(value) && isPlaylist(value.playlist);
}

function isPlaylistTrackItem(value: unknown): value is PlaylistTrackItem {
  return (
    isRecord(value) &&
    typeof value.itemId === 'number' &&
    typeof value.playlistId === 'number' &&
    typeof value.position === 'number' &&
    typeof value.addedAt === 'number' &&
    isTrack(value.track)
  );
}

export function isPlaylistDetailPayload(
  value: unknown,
): value is { playlist: Playlist; tracks: PlaylistTrackItem[] } {
  return (
    isRecord(value) &&
    isPlaylist(value.playlist) &&
    Array.isArray(value.tracks) &&
    value.tracks.every(isPlaylistTrackItem)
  );
}

const SMART_KINDS = new Set<string>(['favorites', 'most-played', 'recently-added']);

export function isSmartPlaylistPayload(value: unknown): value is SmartPlaylistResponse {
  return (
    isRecord(value) &&
    typeof value.kind === 'string' &&
    SMART_KINDS.has(value.kind) &&
    typeof value.title === 'string' &&
    typeof value.description === 'string' &&
    Array.isArray(value.tracks) &&
    value.tracks.every(isTrack)
  );
}

function isHistoryItem(value: unknown): value is PlayHistoryItem {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.trackId === 'number' &&
    typeof value.playedAt === 'number' &&
    typeof value.durationListened === 'number' &&
    (value.track === undefined || isTrack(value.track))
  );
}

export function isHistoryPayload(value: unknown): value is { history: PlayHistoryItem[] } {
  return isRecord(value) && Array.isArray(value.history) && value.history.every(isHistoryItem);
}

function isLyricsLine(value: unknown): value is LyricsLine {
  return isRecord(value) && typeof value.time === 'number' && typeof value.text === 'string';
}

export function isLyricsPayload(value: unknown): value is LyricsResponse {
  return (
    isRecord(value) &&
    typeof value.synced === 'boolean' &&
    typeof value.offsetMs === 'number' &&
    Array.isArray(value.lines) &&
    value.lines.every(isLyricsLine)
  );
}

export function isFolder(value: unknown): value is Folder {
  return (
    isRecord(value) &&
    typeof value.id === 'number' &&
    typeof value.path === 'string' &&
    typeof value.name === 'string' &&
    typeof value.trackCount === 'number' &&
    isNullableNumber(value.lastScannedAt) &&
    typeof value.createdAt === 'number'
  );
}

export function isFoldersPayload(value: unknown): value is { folders: Folder[] } {
  return isRecord(value) && Array.isArray(value.folders) && value.folders.every(isFolder);
}

function isScanResult(value: unknown): value is ScanResult {
  return (
    isRecord(value) &&
    typeof value.added === 'number' &&
    typeof value.updated === 'number' &&
    typeof value.removed === 'number'
  );
}

export function isFolderScanPayload(
  value: unknown,
): value is { folder: Folder; scanResult: ScanResult } {
  return isRecord(value) && isFolder(value.folder) && isScanResult(value.scanResult);
}

export function isScanStatusPayload(value: unknown): value is ScanStatus {
  return (
    isRecord(value) &&
    (value.status === 'idle' || value.status === 'scanning') &&
    typeof value.totalFiles === 'number' &&
    typeof value.processedFiles === 'number'
  );
}

export function isYtHealthPayload(value: unknown): value is YtHealthResponse {
  return (
    isRecord(value) &&
    typeof value.ytDlp === 'boolean' &&
    typeof value.ffmpeg === 'boolean' &&
    isNullableString(value.ytDlpVersion) &&
    typeof value.ready === 'boolean'
  );
}

function isYtSearchResult(value: unknown): value is YtSearchResult {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.title === 'string' &&
    typeof value.channel === 'string' &&
    typeof value.duration === 'number' &&
    isNullableString(value.thumbnail) &&
    typeof value.url === 'string'
  );
}

export function isYtSearchPayload(value: unknown): value is { results: YtSearchResult[] } {
  return (
    isRecord(value) &&
    Array.isArray(value.results) &&
    value.results.every(isYtSearchResult)
  );
}

const YT_JOB_STATUSES = new Set<string>([
  'queued',
  'downloading',
  'processing',
  'completed',
  'error',
  'cancelled',
]);

export function isYtJobData(value: unknown): value is YtDownloadJob {
  return (
    isRecord(value) &&
    typeof value.jobId === 'string' &&
    typeof value.url === 'string' &&
    typeof value.title === 'string' &&
    typeof value.status === 'string' &&
    YT_JOB_STATUSES.has(value.status) &&
    typeof value.progress === 'number' &&
    (value.error === undefined || typeof value.error === 'string') &&
    (value.track === undefined || isTrack(value.track))
  );
}

export function isYtDownloadPayload(value: unknown): value is { job: YtDownloadJob } {
  return isRecord(value) && isYtJobData(value.job);
}

export function extractApiError(payload: unknown, fallback: string): string {
  if (isRecord(payload) && typeof payload.error === 'string' && payload.error.trim()) {
    return payload.error;
  }
  return fallback;
}

export async function readJsonResponse<T>(
  res: Response,
  guard: (value: unknown) => value is T,
  fallbackError = `HTTP ${res.status}`,
): Promise<T> {
  let raw: unknown;
  try {
    raw = await res.json();
  } catch {
    throw new Error(fallbackError);
  }

  if (!res.ok) {
    throw new Error(extractApiError(raw, fallbackError));
  }

  if (!guard(raw)) {
    throw new Error('Dữ liệu phản hồi từ máy chủ không hợp lệ');
  }

  return raw;
}

export async function fetchValidated<T>(
  input: RequestInfo | URL,
  guard: (value: unknown) => value is T,
  init?: RequestInit,
): Promise<T> {
  const res = await fetch(input, init);
  return readJsonResponse(res, guard);
}
