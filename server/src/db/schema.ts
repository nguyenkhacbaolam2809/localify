import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const folders = sqliteTable('folders', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  path: text('path').notNull().unique(),
  name: text('name').notNull(),
  trackCount: integer('track_count').notNull().default(0),
  lastScannedAt: integer('last_scanned_at'),
  createdAt: integer('created_at').notNull(),
});

export const tracks = sqliteTable(
  'tracks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    folderId: integer('folder_id')
      .notNull()
      .references(() => folders.id, { onDelete: 'cascade' }),
    filePath: text('file_path').notNull().unique(),
    fileName: text('file_name').notNull(),
    fileSize: integer('file_size').notNull(),
    fileMtime: integer('file_mtime').notNull(),
    mimeType: text('mime_type').notNull(),
    title: text('title').notNull(),
    artist: text('artist').notNull().default('Unknown Artist'),
    album: text('album').notNull().default('Unknown Album'),
    albumArtist: text('album_artist'),
    genre: text('genre'),
    year: integer('year'),
    trackNumber: integer('track_number'),
    duration: real('duration').notNull().default(0),
    bitrate: integer('bitrate'),
    sampleRate: integer('sample_rate'),
    coverHash: text('cover_hash'),
    hasLrc: integer('has_lrc').notNull().default(0),
    lrcPath: text('lrc_path'),
    playCount: integer('play_count').notNull().default(0),
    lastPlayedAt: integer('last_played_at'),
    isFavorite: integer('is_favorite').notNull().default(0),
    favoritedAt: integer('favorited_at'),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (table) => [
    index('idx_tracks_folder_id').on(table.folderId),
    index('idx_tracks_title').on(table.title),
    index('idx_tracks_artist').on(table.artist),
    index('idx_tracks_album').on(table.album),
    index('idx_tracks_favorite').on(table.isFavorite),
  ],
);

export const playlists = sqliteTable('playlists', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  description: text('description'),
  coverHash: text('cover_hash'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const playlistTracks = sqliteTable(
  'playlist_tracks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    playlistId: integer('playlist_id')
      .notNull()
      .references(() => playlists.id, { onDelete: 'cascade' }),
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    addedAt: integer('added_at').notNull(),
  },
  (table) => [index('idx_playlist_tracks_order').on(table.playlistId, table.position)],
);

export const playHistory = sqliteTable(
  'play_history',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    playedAt: integer('played_at').notNull(),
    durationListened: real('duration_listened').notNull().default(0),
  },
  (table) => [index('idx_play_history_played_at').on(table.playedAt)],
);
