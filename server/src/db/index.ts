import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '../..');

export const DATA_DIR = process.env.LOCALIFY_DATA_DIR || path.join(serverRoot, 'data');
export const CACHE_DIR = process.env.LOCALIFY_CACHE_DIR || path.join(serverRoot, 'cache');
export const COVERS_CACHE_DIR = path.join(CACHE_DIR, 'covers');
export const DB_PATH = process.env.LOCALIFY_DB_PATH || path.join(DATA_DIR, 'localify.db');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(COVERS_CACHE_DIR, { recursive: true });

export const sqlite = new Database(DB_PATH);
sqlite.pragma('foreign_keys = ON');
sqlite.pragma('journal_mode = WAL');

export const db = drizzle(sqlite, { schema });

/**
 * Ensures all SQLite tables and indexes exist on startup without requiring manual migration steps.
 */
export function ensureSchema(): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      track_count INTEGER NOT NULL DEFAULT 0,
      last_scanned_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
      file_path TEXT NOT NULL UNIQUE,
      file_name TEXT NOT NULL,
      file_size INTEGER NOT NULL,
      file_mtime INTEGER NOT NULL,
      mime_type TEXT NOT NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL DEFAULT 'Unknown Artist',
      album TEXT NOT NULL DEFAULT 'Unknown Album',
      album_artist TEXT,
      genre TEXT,
      year INTEGER,
      track_number INTEGER,
      duration REAL NOT NULL DEFAULT 0,
      bitrate INTEGER,
      sample_rate INTEGER,
      cover_hash TEXT,
      has_lrc INTEGER NOT NULL DEFAULT 0,
      lrc_path TEXT,
      play_count INTEGER NOT NULL DEFAULT 0,
      last_played_at INTEGER,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      favorited_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tracks_folder_id ON tracks(folder_id);
    CREATE INDEX IF NOT EXISTS idx_tracks_title ON tracks(title);
    CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks(artist);
    CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks(album);

    CREATE TABLE IF NOT EXISTS playlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      cover_hash TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS playlist_tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      added_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_playlist_tracks_order ON playlist_tracks(playlist_id, position);

    CREATE TABLE IF NOT EXISTS play_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      played_at INTEGER NOT NULL,
      duration_listened REAL NOT NULL DEFAULT 0
    );

    CREATE INDEX IF NOT EXISTS idx_play_history_played_at ON play_history(played_at DESC);
  `);

  // Migrate existing SQLite databases created before Slice 5
  const trackCols = sqlite.prepare(`PRAGMA table_info(tracks)`).all() as Array<{ name: string }>;
  const colNames = new Set(trackCols.map((c) => c.name));
  if (!colNames.has('is_favorite')) {
    sqlite.exec(`ALTER TABLE tracks ADD COLUMN is_favorite INTEGER NOT NULL DEFAULT 0;`);
  }
  if (!colNames.has('favorited_at')) {
    sqlite.exec(`ALTER TABLE tracks ADD COLUMN favorited_at INTEGER;`);
  }
  sqlite.exec(`CREATE INDEX IF NOT EXISTS idx_tracks_favorite ON tracks(is_favorite);`);
}
