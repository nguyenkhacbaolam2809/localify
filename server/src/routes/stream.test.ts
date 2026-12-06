import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import Fastify from 'fastify';
import * as schema from '../db/schema.js';
import { historyRoutes } from './history.js';
import { parseByteRange, streamRoutes } from './stream.js';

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

describe('parseByteRange', () => {
  it('parses standard, open-ended, suffix, and invalid byte ranges', () => {
    assert.deepEqual(parseByteRange('bytes=0-99', 1000), { start: 0, end: 99 });
    assert.deepEqual(parseByteRange('bytes=500-', 1000), { start: 500, end: 999 });
    assert.deepEqual(parseByteRange('bytes=-100', 1000), { start: 900, end: 999 });
    assert.deepEqual(parseByteRange('bytes=0-5000', 1000), { start: 0, end: 999 });
    assert.equal(parseByteRange('bytes=1000-1005', 1000), null);
    assert.equal(parseByteRange('bytes=500-100', 1000), null);
    assert.equal(parseByteRange('invalid', 1000), null);
  });
});

describe('GET /api/stream/:id and /api/history', () => {
  it('serves 200 full stream, 206 Partial Content ranges, 416 invalid range, and records history', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localify-stream-'));
    tempDirs.push(dir);

    const payload = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefgh'); // 44 bytes
    const filePath = path.join(dir, 'sample.mp3');
    fs.writeFileSync(filePath, payload);

    const { sqlite, db } = createTestDb();
    const app = Fastify();
    await app.register(streamRoutes, { db: db as never });
    await app.register(historyRoutes, { db: db as never });

    try {
      const now = Date.now();
      const [folder] = await db
        .insert(schema.folders)
        .values({ path: dir, name: 'Stream Test', createdAt: now })
        .returning();

      const [track] = await db
        .insert(schema.tracks)
        .values({
          folderId: folder.id,
          filePath,
          fileName: 'sample.mp3',
          fileSize: payload.length,
          fileMtime: now,
          mimeType: 'audio/mpeg',
          title: 'Sample Track',
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      // 1. Full request without Range -> 200
      const fullRes = await app.inject({ method: 'GET', url: `/api/stream/${track.id}` });
      assert.equal(fullRes.statusCode, 200);
      assert.equal(fullRes.headers['accept-ranges'], 'bytes');
      assert.equal(fullRes.headers['content-type'], 'audio/mpeg');
      assert.equal(fullRes.rawPayload.length, payload.length);
      assert.deepEqual(fullRes.rawPayload, payload);

      // 2. Partial range from start -> 206
      const startRes = await app.inject({
        method: 'GET',
        url: `/api/stream/${track.id}`,
        headers: { range: 'bytes=0-15' },
      });
      assert.equal(startRes.statusCode, 206);
      assert.equal(startRes.headers['content-range'], 'bytes 0-15/44');
      assert.equal(startRes.headers['content-length'], '16');
      assert.equal(startRes.body, '0123456789ABCDEF');

      // 3. Partial range in middle -> 206
      const midRes = await app.inject({
        method: 'GET',
        url: `/api/stream/${track.id}`,
        headers: { range: 'bytes=10-19' },
      });
      assert.equal(midRes.statusCode, 206);
      assert.equal(midRes.headers['content-range'], 'bytes 10-19/44');
      assert.equal(midRes.body, 'ABCDEFGHIJ');

      // 4. Open-ended range to EOF -> 206
      const endRes = await app.inject({
        method: 'GET',
        url: `/api/stream/${track.id}`,
        headers: { range: 'bytes=36-' },
      });
      assert.equal(endRes.statusCode, 206);
      assert.equal(endRes.headers['content-range'], 'bytes 36-43/44');
      assert.equal(endRes.body, 'abcdefgh');

      // 5. Out-of-bounds range -> 416
      const badRangeRes = await app.inject({
        method: 'GET',
        url: `/api/stream/${track.id}`,
        headers: { range: 'bytes=100-200' },
      });
      assert.equal(badRangeRes.statusCode, 416);
      assert.equal(badRangeRes.headers['content-range'], 'bytes */44');

      // 6. Missing track -> 404
      const missingRes = await app.inject({ method: 'GET', url: '/api/stream/99999' });
      assert.equal(missingRes.statusCode, 404);

      // 7. Record play history & verify playCount increments
      const histPost = await app.inject({
        method: 'POST',
        url: '/api/history',
        payload: { trackId: track.id, durationListened: 12.5 },
      });
      assert.equal(histPost.statusCode, 201);

      const histGet = await app.inject({ method: 'GET', url: '/api/history?limit=10' });
      assert.equal(histGet.statusCode, 200);
      const histBody = histGet.json<{ history: Array<{ trackId: number; track: { playCount: number } }> }>();
      assert.equal(histBody.history.length, 1);
      assert.equal(histBody.history[0].trackId, track.id);
      assert.equal(histBody.history[0].track.playCount, 1);
    } finally {
      await app.close();
      sqlite.close();
    }
  });
});
