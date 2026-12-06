import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from '../db/schema.js';
import {
  cancelYouTubeDownload,
  getDownloadJob,
  parseYtProgressLine,
  parseYtSearchOutput,
  startYouTubeDownload,
  validateThumbnailUrl,
  validateYouTubeUrl,
} from './youtube.js';

function createYtTestDb() {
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

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

async function waitForJobStatus(
  jobId: string,
  expectedStatuses: string[],
  timeoutMs = 3000,
) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const job = getDownloadJob(jobId);
    if (job && expectedStatuses.includes(job.status)) {
      return job;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  return getDownloadJob(jobId);
}

describe('youtube parsers and validators', () => {
  it('parses yt-dlp flat-playlist JSON lines and skips invalid lines', () => {
    const raw = [
      'not json',
      JSON.stringify({
        id: 'abc123',
        title: 'Lofi 10 Seconds',
        uploader: 'Chill Channel',
        duration: 10,
        thumbnails: [{ url: 'https://i.ytimg.com/vi/abc123/default.jpg' }],
        url: 'https://www.youtube.com/watch?v=abc123',
      }),
      JSON.stringify({
        id: 'xyz789',
        title: 'Ambient Beat',
        channel: 'Audio Lab',
        duration: null,
      }),
    ].join('\n');

    const results = parseYtSearchOutput(raw);
    assert.equal(results.length, 2);
    assert.deepEqual(results[0], {
      id: 'abc123',
      title: 'Lofi 10 Seconds',
      channel: 'Chill Channel',
      duration: 10,
      thumbnail: 'https://i.ytimg.com/vi/abc123/default.jpg',
      url: 'https://www.youtube.com/watch?v=abc123',
    });
    assert.deepEqual(results[1], {
      id: 'xyz789',
      title: 'Ambient Beat',
      channel: 'Audio Lab',
      duration: 0,
      thumbnail: 'https://i.ytimg.com/vi/xyz789/hqdefault.jpg',
      url: 'https://www.youtube.com/watch?v=xyz789',
    });
  });

  it('parses yt-dlp --newline progress percentages and processing lines', () => {
    assert.deepEqual(
      parseYtProgressLine('[download]  45.2% of ~  3.24MiB at  1.50MiB/s ETA 00:01'),
      { progress: 45.2, status: 'downloading' },
    );

    assert.deepEqual(
      parseYtProgressLine('[download] 100% of    3.10MiB in 00:00:02 at 1.55MiB/s'),
      { progress: 100, status: 'downloading' },
    );

    assert.deepEqual(
      parseYtProgressLine('[download] Destination: /music/Lofi Beat.webm'),
      { status: 'downloading', destinationPath: '/music/Lofi Beat.webm' },
    );

    assert.deepEqual(
      parseYtProgressLine('[ExtractAudio] Destination: /music/Lofi Beat.mp3'),
      { status: 'processing', destinationPath: '/music/Lofi Beat.mp3' },
    );

    assert.deepEqual(parseYtProgressLine('[EmbedThumbnail] ffmpeg: Adding thumbnail'), {
      status: 'processing',
      destinationPath: undefined,
    });
  });

  it('validates YouTube and thumbnail URLs safely', () => {
    assert.equal(
      validateYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    );
    assert.equal(
      validateYouTubeUrl('https://youtu.be/dQw4w9WgXcQ'),
      'https://youtu.be/dQw4w9WgXcQ',
    );
    assert.equal(validateYouTubeUrl('https://evil.example.com/watch?v=1'), null);
    assert.equal(validateYouTubeUrl('file:///etc/passwd'), null);
    assert.equal(validateYouTubeUrl('not-a-url'), null);

    assert.equal(
      validateThumbnailUrl('https://i.ytimg.com/vi/abc123/hqdefault.jpg'),
      'https://i.ytimg.com/vi/abc123/hqdefault.jpg',
    );
    assert.equal(validateThumbnailUrl('http://i.ytimg.com/vi/abc123/hqdefault.jpg'), null);
    assert.equal(validateThumbnailUrl('https://127.0.0.1/secret.png'), null);
    assert.equal(validateThumbnailUrl('https://evil.example.com/a.jpg'), null);
  });

  it('cleans up .part files in staging dir on early cancellation before Destination line', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localify-yt-cancel-'));
    tempDirs.push(dir);
    const { sqlite, db } = createYtTestDb();

    try {
      const [folder] = await db
        .insert(schema.folders)
        .values({ path: dir, name: 'YT', createdAt: Date.now() })
        .returning();

      const fakeSpawn: typeof spawn = ((_cmd: string, args: readonly string[], opts?: object) => {
        const outIdx = args.indexOf('-o');
        const outTemplate = outIdx >= 0 ? args[outIdx + 1] : '';
        const stagingDir = path.dirname(outTemplate);
        const script = `
          const fs = require('fs');
          const path = require('path');
          fs.writeFileSync(path.join(${JSON.stringify(stagingDir)}, 'partial.webm.part'), 'chunk');
          fs.writeFileSync(path.join(${JSON.stringify(stagingDir)}, 'partial.ytdl'), 'meta');
          setInterval(() => {}, 1000);
        `;
        return spawn(process.execPath, ['-e', script], opts);
      }) as typeof spawn;

      const job = await startYouTubeDownload(
        { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', targetFolderId: folder.id },
        {
          skipDependencyCheck: true,
          spawnFn: fakeSpawn,
          db: db as never,
        },
      );

      // Give child a moment to create .part files without emitting Destination:
      await new Promise((r) => setTimeout(r, 120));
      const cancelled = await cancelYouTubeDownload(job.jobId);
      assert.equal(cancelled, true);

      const finalJob = await waitForJobStatus(job.jobId, ['cancelled']);
      assert.equal(finalJob?.status, 'cancelled');
      assert.deepEqual(fs.readdirSync(dir), []);
    } finally {
      sqlite.close();
    }
  });

  it('buffers chunked stderr lines and enforces download timeout cleanly', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'localify-yt-timeout-'));
    tempDirs.push(dir);
    const { sqlite, db } = createYtTestDb();

    try {
      const [folder] = await db
        .insert(schema.folders)
        .values({ path: dir, name: 'YT', createdAt: Date.now() })
        .returning();

      const fakeSpawn: typeof spawn = ((_cmd: string, _args: readonly string[], opts?: object) => {
        const script = `
          process.stderr.write('[download]  ');
          setTimeout(() => {
            process.stderr.write('75.5% of 10MiB\\n');
          }, 30);
          setInterval(() => {}, 1000);
        `;
        return spawn(process.execPath, ['-e', script], opts);
      }) as typeof spawn;

      const job = await startYouTubeDownload(
        { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', targetFolderId: folder.id },
        {
          skipDependencyCheck: true,
          downloadTimeoutMs: 200,
          spawnFn: fakeSpawn,
          db: db as never,
        },
      );

      const finalJob = await waitForJobStatus(job.jobId, ['error']);
      assert.equal(finalJob?.status, 'error');
      assert.equal(finalJob?.progress, 75.5);
      assert.match(finalJob?.error ?? '', /Quá thời gian/);
      assert.deepEqual(fs.readdirSync(dir), []);
    } finally {
      sqlite.close();
    }
  });
});
