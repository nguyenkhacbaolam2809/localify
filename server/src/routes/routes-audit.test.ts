import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import Fastify from 'fastify';
import * as schema from '../db/schema.js';
import { coverRoutes } from './covers.js';
import { folderRoutes } from './folders.js';
import { historyRoutes } from './history.js';
import { lyricsRoutes } from './lyrics.js';
import { playlistRoutes } from './playlists.js';
import { streamRoutes } from './stream.js';
import { trackRoutes } from './tracks.js';
import { youtubeRoutes } from './youtube.js';

function createTestDb() {
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(`
    CREATE TABLE folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      path TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      track_count INTEGER NOT NULL DEFAULT 0,
      last_scanned_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE tracks (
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
    CREATE TABLE playlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      cover_hash TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE playlist_tracks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      added_at INTEGER NOT NULL
    );
    CREATE TABLE play_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
      played_at INTEGER NOT NULL,
      duration_listened REAL NOT NULL DEFAULT 0
    );
  `);
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('Audit fixes for REST API routes', () => {
  it('validates playlist/track/youtube inputs, escapes LIKE wildcards, and provides GET /api/tracks/:id', async () => {
    const { sqlite, db } = createTestDb();
    const app = Fastify();
    await app.register(trackRoutes, { db: db as never });
    await app.register(playlistRoutes, { db: db as never });
    await app.register(folderRoutes, { db: db as never });
    await app.register(historyRoutes, { db: db as never });
    await app.register(youtubeRoutes);

    try {
      const now = Date.now();
      const [folder] = await db
        .insert(schema.folders)
        .values({ path: '/music', name: 'Music', createdAt: now })
        .returning();

      const insertedTracks = await db
        .insert(schema.tracks)
        .values([
          {
            folderId: folder.id,
            filePath: '/music/100pct.mp3',
            fileName: '100pct.mp3',
            fileSize: 1000,
            fileMtime: now,
            mimeType: 'audio/mpeg',
            title: '100% Pure',
            artist: 'Artist_One',
            album: 'Alpha\\Beta',
            createdAt: now,
            updatedAt: now,
          },
          {
            folderId: folder.id,
            filePath: '/music/normal.mp3',
            fileName: 'normal.mp3',
            fileSize: 1000,
            fileMtime: now,
            mimeType: 'audio/mpeg',
            title: '1000 Nights',
            artist: 'ArtistXOne',
            album: 'Gamma',
            createdAt: now + 1,
            updatedAt: now + 1,
          },
        ])
        .returning();

      // 2.3: LIKE escaping for %, _, \
      const pctSearch = await app.inject({
        method: 'GET',
        url: '/api/tracks?q=' + encodeURIComponent('100%'),
      });
      assert.equal(pctSearch.statusCode, 200);
      assert.equal(pctSearch.json<{ total: number }>().total, 1);
      assert.equal(pctSearch.json<{ tracks: Array<{ title: string }> }>().tracks[0].title, '100% Pure');

      const underscoreSearch = await app.inject({
        method: 'GET',
        url: '/api/tracks?q=' + encodeURIComponent('Artist_One'),
      });
      assert.equal(underscoreSearch.statusCode, 200);
      assert.equal(underscoreSearch.json<{ total: number }>().total, 1);

      const backslashSearch = await app.inject({
        method: 'GET',
        url: '/api/tracks?q=' + encodeURIComponent('Alpha\\Beta'),
      });
      assert.equal(backslashSearch.statusCode, 200);
      assert.equal(backslashSearch.json<{ total: number }>().total, 1);

      // 2.3: Invalid folderId returns 400 instead of silent ignore
      const badFolderQuery = await app.inject({ method: 'GET', url: '/api/tracks?folderId=abc' });
      assert.equal(badFolderQuery.statusCode, 400);
      assert.equal(badFolderQuery.json<{ code: string }>().code, 'INVALID_ID');

      // 2.3: GET /api/tracks/:id
      const trackDetailRes = await app.inject({
        method: 'GET',
        url: `/api/tracks/${insertedTracks[0].id}`,
      });
      assert.equal(trackDetailRes.statusCode, 200);
      assert.equal(trackDetailRes.json<{ track: { title: string } }>().track.title, '100% Pure');

      const missingTrackRes = await app.inject({ method: 'GET', url: '/api/tracks/999999' });
      assert.equal(missingTrackRes.statusCode, 404);

      const invalidTrackRes = await app.inject({ method: 'GET', url: '/api/tracks/bad' });
      assert.equal(invalidTrackRes.statusCode, 400);

      // 2.2: Non-boolean favorite rejected
      const badFav = await app.inject({
        method: 'POST',
        url: `/api/tracks/${insertedTracks[0].id}/favorite`,
        payload: { favorite: 'yes' },
      });
      assert.equal(badFav.statusCode, 400);

      // 2.2: Folder input type validation
      const badFolderPost = await app.inject({
        method: 'POST',
        url: '/api/folders',
        payload: { path: 12345 },
      });
      assert.equal(badFolderPost.statusCode, 400);
      assert.equal(badFolderPost.json<{ code: string }>().code, 'INVALID_PATH');

      // 2.2: Playlist type validation
      const badCreatePl = await app.inject({
        method: 'POST',
        url: '/api/playlists',
        payload: { name: 123 },
      });
      assert.equal(badCreatePl.statusCode, 400);

      const createPl = await app.inject({
        method: 'POST',
        url: '/api/playlists',
        payload: { name: 'Valid' },
      });
      assert.equal(createPl.statusCode, 201);
      const playlistId = createPl.json<{ playlist: { id: number } }>().playlist.id;

      const badPatchPl = await app.inject({
        method: 'PATCH',
        url: `/api/playlists/${playlistId}`,
        payload: { name: 999 },
      });
      assert.equal(badPatchPl.statusCode, 400);

      const badAddTracks = await app.inject({
        method: 'POST',
        url: `/api/playlists/${playlistId}/tracks`,
        payload: { trackIds: 'not-an-array' },
      });
      assert.equal(badAddTracks.statusCode, 400);

      await app.inject({
        method: 'POST',
        url: `/api/playlists/${playlistId}/tracks`,
        payload: { trackIds: [insertedTracks[0].id, insertedTracks[1].id] },
      });

      const detail = await app.inject({ method: 'GET', url: `/api/playlists/${playlistId}` });
      const items = detail.json<{ tracks: Array<{ itemId: number }> }>().tracks;

      const badReorderNonArray = await app.inject({
        method: 'PATCH',
        url: `/api/playlists/${playlistId}/reorder`,
        payload: { itemIds: '1,2' },
      });
      assert.equal(badReorderNonArray.statusCode, 400);

      const missingPlaylistReorder = await app.inject({
        method: 'PATCH',
        url: '/api/playlists/99999/reorder',
        payload: { itemIds: [items[0].itemId] },
      });
      assert.equal(missingPlaylistReorder.statusCode, 404);

      const duplicateReorder = await app.inject({
        method: 'PATCH',
        url: `/api/playlists/${playlistId}/reorder`,
        payload: { itemIds: [items[0].itemId, items[0].itemId] },
      });
      assert.equal(duplicateReorder.statusCode, 400);

      // 2.2: YouTube targetFolderId validation
      const badYtFolder = await app.inject({
        method: 'POST',
        url: '/api/yt/download',
        payload: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', targetFolderId: 'abc' },
      });
      assert.equal(badYtFolder.statusCode, 400);
      assert.equal(badYtFolder.json<{ code: string }>().code, 'INVALID_FOLDER_ID');

      // 3.2: YouTube thumbnail proxy rejects non-YouTube hosts (SSRF guard)
      const ssrfThumb = await app.inject({
        method: 'GET',
        url: '/api/yt/thumbnail?url=' + encodeURIComponent('http://127.0.0.1:8080/secret'),
      });
      assert.equal(ssrfThumb.statusCode, 400);
    } finally {
      await app.close();
      sqlite.close();
    }
  });

  it('returns 404 NO_LYRICS when .lrc file is missing on disk and handles stream client abort cleanly', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localify-audit-'));
    tempDirs.push(dir);

    const bigAudio = Buffer.alloc(1024 * 1024, 65); // 1 MiB
    const audioPath = path.join(dir, 'big.mp3');
    fs.writeFileSync(audioPath, bigAudio);

    const validLrcPath = path.join(dir, 'valid.lrc');
    fs.writeFileSync(validLrcPath, '[00:01.00]Hello world\n');

    const { sqlite, db } = createTestDb();
    const app = Fastify();
    await app.register(lyricsRoutes, { db: db as never });
    await app.register(streamRoutes, { db: db as never });
    await app.register(coverRoutes);

    try {
      const now = Date.now();
      const [folder] = await db
        .insert(schema.folders)
        .values({ path: dir, name: 'Audit', createdAt: now })
        .returning();

      const [trackMissingLrc, trackValidLrc] = await db
        .insert(schema.tracks)
        .values([
          {
            folderId: folder.id,
            filePath: audioPath,
            fileName: 'big.mp3',
            fileSize: bigAudio.length,
            fileMtime: now,
            mimeType: 'audio/mpeg',
            title: 'Big Audio',
            hasLrc: 1,
            lrcPath: path.join(dir, 'deleted.lrc'),
            createdAt: now,
            updatedAt: now,
          },
          {
            folderId: folder.id,
            filePath: path.join(dir, 'valid.mp3'),
            fileName: 'valid.mp3',
            fileSize: 100,
            fileMtime: now,
            mimeType: 'audio/mpeg',
            title: 'Valid LRC',
            hasLrc: 1,
            lrcPath: validLrcPath,
            createdAt: now + 1,
            updatedAt: now + 1,
          },
        ])
        .returning();

      const missingLrcRes = await app.inject({
        method: 'GET',
        url: `/api/tracks/${trackMissingLrc.id}/lyrics`,
      });
      assert.equal(missingLrcRes.statusCode, 404);
      assert.equal(missingLrcRes.json<{ code: string }>().code, 'NO_LYRICS');

      const validLrcRes = await app.inject({
        method: 'GET',
        url: `/api/tracks/${trackValidLrc.id}/lyrics`,
      });
      assert.equal(validLrcRes.statusCode, 200);
      assert.equal(validLrcRes.json<{ synced: boolean; lines: unknown[] }>().synced, true);

      // Test stream premature abort over real HTTP socket
      const address = await app.listen({ port: 0, host: '127.0.0.1' });
      await new Promise<void>((resolve, reject) => {
        const req = http.get(`${address}/api/stream/${trackMissingLrc.id}`, (res) => {
          assert.equal(res.statusCode, 200);
          res.once('data', () => {
            req.destroy();
            resolve();
          });
          res.on('error', () => {
            // Expected on abort
          });
        });
        req.on('error', (err) => {
          if ((err as NodeJS.ErrnoException).code !== 'ECONNRESET') {
            reject(err);
          } else {
            resolve();
          }
        });
      });
    } finally {
      await app.close();
      sqlite.close();
    }
  });
});
