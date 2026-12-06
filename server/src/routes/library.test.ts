import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import Fastify from 'fastify';
import * as schema from '../db/schema.js';
import { playlistRoutes } from './playlists.js';
import { trackRoutes } from './tracks.js';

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
  `);
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

describe('Library search, artists, albums, and playlists CRUD', () => {
  it('filters/searches tracks, aggregates artists/albums, and performs playlist CRUD + reorder', async () => {
    const { sqlite, db } = createTestDb();
    const app = Fastify();
    await app.register(trackRoutes, { db: db as never });
    await app.register(playlistRoutes, { db: db as never });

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
            filePath: '/music/a.mp3',
            fileName: 'a.mp3',
            fileSize: 1000,
            fileMtime: now,
            mimeType: 'audio/mpeg',
            title: 'Midnight Rain',
            artist: 'Taylor',
            album: 'Midnights',
            hasLrc: 1,
            playCount: 5,
            createdAt: now,
            updatedAt: now,
          },
          {
            folderId: folder.id,
            filePath: '/music/b.flac',
            fileName: 'b.flac',
            fileSize: 2000,
            fileMtime: now,
            mimeType: 'audio/flac',
            title: 'Ocean Eyes',
            artist: 'Billie',
            album: 'EP',
            hasLrc: 0,
            playCount: 10,
            createdAt: now + 1,
            updatedAt: now + 1,
          },
        ])
        .returning();

      // Search q=midnight
      const searchRes = await app.inject({ method: 'GET', url: '/api/tracks?q=midnight' });
      assert.equal(searchRes.statusCode, 200);
      assert.equal(searchRes.json<{ total: number }>().total, 1);

      // Filter hasLrc=1
      const lrcRes = await app.inject({ method: 'GET', url: '/api/tracks?hasLrc=1' });
      assert.equal(lrcRes.json<{ total: number }>().total, 1);

      // Sort by plays desc
      const sortRes = await app.inject({ method: 'GET', url: '/api/tracks?sort=plays&order=desc' });
      assert.equal(sortRes.json<{ tracks: Array<{ title: string }> }>().tracks[0].title, 'Ocean Eyes');

      // Artists & Albums
      const artistsRes = await app.inject({ method: 'GET', url: '/api/artists' });
      assert.equal(artistsRes.json<{ artists: unknown[] }>().artists.length, 2);

      const albumsRes = await app.inject({ method: 'GET', url: '/api/albums' });
      assert.equal(albumsRes.json<{ albums: unknown[] }>().albums.length, 2);

      // Create playlist
      const createPl = await app.inject({
        method: 'POST',
        url: '/api/playlists',
        payload: { name: 'Chill Vibes', description: 'Late night' },
      });
      assert.equal(createPl.statusCode, 201);
      const playlistId = createPl.json<{ playlist: { id: number } }>().playlist.id;

      // Add 2 tracks
      const addRes = await app.inject({
        method: 'POST',
        url: `/api/playlists/${playlistId}/tracks`,
        payload: { trackIds: [insertedTracks[0].id, insertedTracks[1].id] },
      });
      assert.equal(addRes.statusCode, 201);
      assert.equal(addRes.json<{ added: number }>().added, 2);

      // Fetch playlist detail
      const detailRes = await app.inject({ method: 'GET', url: `/api/playlists/${playlistId}` });
      assert.equal(detailRes.statusCode, 200);
      const items = detailRes.json<{ tracks: Array<{ itemId: number; track: { title: string } }> }>().tracks;
      assert.equal(items.length, 2);
      assert.equal(items[0].track.title, 'Midnight Rain');

      // Reorder tracks (swap)
      const reorderRes = await app.inject({
        method: 'PATCH',
        url: `/api/playlists/${playlistId}/reorder`,
        payload: { itemIds: [items[1].itemId, items[0].itemId] },
      });
      assert.equal(reorderRes.statusCode, 200);

      const afterReorder = await app.inject({ method: 'GET', url: `/api/playlists/${playlistId}` });
      assert.equal(
        afterReorder.json<{ tracks: Array<{ track: { title: string } }> }>().tracks[0].track.title,
        'Ocean Eyes',
      );

      // Rename playlist
      const patchRes = await app.inject({
        method: 'PATCH',
        url: `/api/playlists/${playlistId}`,
        payload: { name: 'Night Mix' },
      });
      assert.equal(patchRes.statusCode, 200);
      assert.equal(patchRes.json<{ playlist: { name: string } }>().playlist.name, 'Night Mix');

      // Remove 1 track
      const delItemRes = await app.inject({
        method: 'DELETE',
        url: `/api/playlists/${playlistId}/tracks/${items[0].itemId}`,
      });
      assert.equal(delItemRes.statusCode, 200);

      // Delete playlist
      const delPlRes = await app.inject({ method: 'DELETE', url: `/api/playlists/${playlistId}` });
      assert.equal(delPlRes.statusCode, 200);

      // Favorite toggle & Smart Playlists (Slice 5)
      const favOnRes = await app.inject({
        method: 'POST',
        url: `/api/tracks/${insertedTracks[0].id}/favorite`,
        payload: { favorite: true },
      });
      assert.equal(favOnRes.statusCode, 200);
      assert.equal(favOnRes.json<{ track: { isFavorite: boolean } }>().track.isFavorite, true);

      const favFilterRes = await app.inject({ method: 'GET', url: '/api/tracks?favorite=1' });
      assert.equal(favFilterRes.json<{ total: number }>().total, 1);

      const smartFavRes = await app.inject({
        method: 'GET',
        url: '/api/smart-playlists/favorites',
      });
      assert.equal(smartFavRes.statusCode, 200);
      assert.equal(smartFavRes.json<{ tracks: Array<{ id: number }> }>().tracks.length, 1);

      const smartMostRes = await app.inject({
        method: 'GET',
        url: '/api/smart-playlists/most-played',
      });
      assert.equal(smartMostRes.statusCode, 200);
      assert.equal(
        smartMostRes.json<{ tracks: Array<{ title: string }> }>().tracks[0].title,
        'Ocean Eyes',
      );

      const smartRecentRes = await app.inject({
        method: 'GET',
        url: '/api/smart-playlists/recently-added',
      });
      assert.equal(smartRecentRes.statusCode, 200);
      assert.equal(smartRecentRes.json<{ tracks: unknown[] }>().tracks.length, 2);

      const smartInvalidRes = await app.inject({
        method: 'GET',
        url: '/api/smart-playlists/unknown',
      });
      assert.equal(smartInvalidRes.statusCode, 404);
    } finally {
      await app.close();
      sqlite.close();
    }
  });
});
