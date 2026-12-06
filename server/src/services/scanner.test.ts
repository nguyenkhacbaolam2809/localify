import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from '../db/schema.js';
import { resolveCachedCover, saveCoverToCache } from './coverCache.js';
import { collectAudioFiles, scanFolder } from './scanner.js';

/**
 * Creates a minimal valid 44-byte RIFF/WAV file (1 second of 8kHz mono 8-bit PCM header).
 */
function createMinimalWavBuffer(): Buffer {
  const buf = Buffer.alloc(44);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM chunk size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(8000, 24); // Sample rate
  buf.writeUInt32LE(8000, 28); // Byte rate
  buf.writeUInt16LE(1, 32); // Block align
  buf.writeUInt16LE(8, 34); // Bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(0, 40);
  return buf;
}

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
  `);
  return { sqlite, db: drizzle(sqlite, { schema }) };
}

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localify-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('coverCache', () => {
  it('deduplicates identical cover bytes and rejects path traversal', () => {
    const coversDir = makeTempDir();
    const imgBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);

    const hash1 = saveCoverToCache({ format: 'image/jpeg', data: imgBytes }, coversDir);
    const hash2 = saveCoverToCache({ format: 'image/jpeg', data: imgBytes }, coversDir);

    assert.equal(hash1, hash2);
    assert.match(hash1, /^[a-f0-9]{64}\.jpg$/);

    const resolved = resolveCachedCover(hash1, coversDir);
    assert.ok(resolved);
    assert.equal(resolved.mimeType, 'image/jpeg');

    assert.equal(resolveCachedCover('../etc/passwd', coversDir), null);
    assert.equal(resolveCachedCover('not-a-valid-hash.jpg', coversDir), null);
  });
});

describe('scanner', () => {
  it('recursively collects supported audio files and ignores hidden/non-audio files', async () => {
    const musicDir = makeTempDir();
    const nestedDir = path.join(musicDir, 'Album');
    const hiddenDir = path.join(musicDir, '.hidden');
    fs.mkdirSync(nestedDir, { recursive: true });
    fs.mkdirSync(hiddenDir, { recursive: true });

    fs.writeFileSync(path.join(musicDir, 'track1.mp3'), 'dummy');
    fs.writeFileSync(path.join(nestedDir, 'track2.flac'), 'dummy');
    fs.writeFileSync(path.join(nestedDir, 'notes.txt'), 'ignore');
    fs.writeFileSync(path.join(hiddenDir, 'secret.mp3'), 'ignore');

    const files = await collectAudioFiles(musicDir);
    assert.equal(files.length, 2);
    assert.ok(files.some((f) => f.endsWith('track1.mp3')));
    assert.ok(files.some((f) => f.endsWith('track2.flac')));
  });

  it('scans folder into SQLite, detects .lrc, skips unchanged on rescan, and cleans deleted files', async () => {
    const musicDir = makeTempDir();
    const coversDir = makeTempDir();
    const wavPath = path.join(musicDir, 'chill-beat.wav');
    const lrcPath = path.join(musicDir, 'chill-beat.lrc');

    fs.writeFileSync(wavPath, createMinimalWavBuffer());
    fs.writeFileSync(lrcPath, '[00:01.00]Hello offline');

    const { sqlite, db } = createTestDb();
    try {
      const [folder] = await db
        .insert(schema.folders)
        .values({
          path: musicDir,
          name: 'Test Music',
          createdAt: Date.now(),
        })
        .returning();

      // First scan: adds 1 track with hasLrc = 1
      const first = await scanFolder(folder.id, musicDir, { db: db as never, coversDir });
      assert.deepEqual(first, { added: 1, updated: 0, removed: 0 });

      const rowsAfterFirst = await db.select().from(schema.tracks);
      assert.equal(rowsAfterFirst.length, 1);
      assert.equal(rowsAfterFirst[0].title, 'chill-beat');
      assert.equal(rowsAfterFirst[0].mimeType, 'audio/wav');
      assert.equal(rowsAfterFirst[0].sampleRate, 8000);
      assert.equal(rowsAfterFirst[0].hasLrc, 1);
      assert.equal(rowsAfterFirst[0].lrcPath, lrcPath);

      // Second scan without changes: incremental skip
      const second = await scanFolder(folder.id, musicDir, { db: db as never, coversDir });
      assert.deepEqual(second, { added: 0, updated: 0, removed: 0 });

      // Remove file from disk and rescan: removes track from DB
      fs.unlinkSync(wavPath);
      const third = await scanFolder(folder.id, musicDir, { db: db as never, coversDir });
      assert.deepEqual(third, { added: 0, updated: 0, removed: 1 });

      const rowsAfterDelete = await db.select().from(schema.tracks);
      assert.equal(rowsAfterDelete.length, 0);
    } finally {
      sqlite.close();
    }
  });
});
