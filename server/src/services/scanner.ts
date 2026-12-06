import fs from 'node:fs/promises';
import path from 'node:path';
import { eq, inArray } from 'drizzle-orm';
import { parseFile, selectCover } from 'music-metadata';
import type { ScanResult, ScanStatus, Track } from '@localify/shared';
import { COVERS_CACHE_DIR, db as defaultDb } from '../db/index.js';
import { folders, tracks } from '../db/schema.js';
import { saveCoverToCache } from './coverCache.js';

const AUDIO_EXTENSIONS: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.flac': 'audio/flac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
};

let currentScanStatus: ScanStatus = {
  status: 'idle',
  totalFiles: 0,
  processedFiles: 0,
};

export function getScanStatus(): ScanStatus {
  return { ...currentScanStatus };
}

/**
 * Recursively collects supported audio file paths inside rootDir.
 */
export async function collectAudioFiles(rootDir: string): Promise<string[]> {
  const results: string[] = [];

  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (ext in AUDIO_EXTENSIONS) {
          results.push(fullPath);
        }
      }
    }
  }

  await walk(rootDir);
  results.sort();
  return results;
}

async function findLrcPath(audioPath: string): Promise<string | null> {
  const ext = path.extname(audioPath);
  const candidate = `${audioPath.slice(0, -ext.length)}.lrc`;
  try {
    const stat = await fs.stat(candidate);
    return stat.isFile() ? candidate : null;
  } catch {
    return null;
  }
}

export interface ScanFolderOptions {
  db?: typeof defaultDb;
  coversDir?: string;
}

/**
 * Extracts metadata and cover art for a single audio file and upserts it into SQLite.
 */
export async function indexAudioFile(
  folderId: number,
  filePath: string,
  options: ScanFolderOptions = {},
): Promise<Track | null> {
  const database = options.db ?? defaultDb;
  const coversDir = options.coversDir ?? COVERS_CACHE_DIR;

  let stat;
  try {
    stat = await fs.stat(filePath);
  } catch {
    return null;
  }

  const ext = path.extname(filePath).toLowerCase();
  const fileName = path.basename(filePath);
  const mimeType = AUDIO_EXTENSIONS[ext] ?? 'application/octet-stream';
  const fileMtime = Math.trunc(stat.mtimeMs);
  const lrcPath = await findLrcPath(filePath);
  const now = Date.now();

  let title = path.basename(filePath, ext);
  let artist = 'Unknown Artist';
  let album = 'Unknown Album';
  let albumArtist: string | null = null;
  let genre: string | null = null;
  let year: number | null = null;
  let trackNumber: number | null = null;
  let duration = 0;
  let bitrate: number | null = null;
  let sampleRate: number | null = null;
  let coverHash: string | null = null;

  try {
    const metadata = await parseFile(filePath, { duration: true });
    const { common, format } = metadata;

    if (common.title?.trim()) title = common.title.trim();
    if (common.artist?.trim()) artist = common.artist.trim();
    if (common.album?.trim()) album = common.album.trim();
    if (common.albumartist?.trim()) albumArtist = common.albumartist.trim();
    if (common.genre?.[0]?.trim()) genre = common.genre[0].trim();
    if (typeof common.year === 'number') year = common.year;
    if (typeof common.track?.no === 'number') trackNumber = common.track.no;
    if (typeof format.duration === 'number' && Number.isFinite(format.duration)) {
      duration = format.duration;
    }
    if (typeof format.bitrate === 'number') bitrate = Math.round(format.bitrate);
    if (typeof format.sampleRate === 'number') sampleRate = format.sampleRate;

    const cover = selectCover(common.picture);
    if (cover) {
      coverHash = saveCoverToCache(cover, coversDir);
    }
  } catch {
    // Keep filename-based fallback metadata when a file has unreadable tags
  }

  const [upserted] = await database
    .insert(tracks)
    .values({
      folderId,
      filePath,
      fileName,
      fileSize: stat.size,
      fileMtime,
      mimeType,
      title,
      artist,
      album,
      albumArtist,
      genre,
      year,
      trackNumber,
      duration,
      bitrate,
      sampleRate,
      coverHash,
      hasLrc: lrcPath ? 1 : 0,
      lrcPath,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: tracks.filePath,
      set: {
        folderId,
        fileName,
        fileSize: stat.size,
        fileMtime,
        mimeType,
        title,
        artist,
        album,
        albumArtist,
        genre,
        year,
        trackNumber,
        duration,
        bitrate,
        sampleRate,
        coverHash,
        hasLrc: lrcPath ? 1 : 0,
        lrcPath,
        updatedAt: now,
      },
    })
    .returning();

  if (!upserted) return null;

  return {
    ...upserted,
    hasLrc: Boolean(upserted.hasLrc),
    isFavorite: Boolean(upserted.isFavorite),
  };
}

/**
 * Scans a registered folder recursively, extracts ID3/Vorbis metadata and cover art,
 * performs incremental updates based on file mtime, and removes deleted files from SQLite.
 */
export async function scanFolder(
  folderId: number,
  folderPath: string,
  options: ScanFolderOptions = {},
): Promise<ScanResult> {
  const database = options.db ?? defaultDb;

  const audioFiles = await collectAudioFiles(folderPath);
  currentScanStatus = {
    status: 'scanning',
    totalFiles: audioFiles.length,
    processedFiles: 0,
  };

  let added = 0;
  let updated = 0;
  let removed = 0;

  try {
    const existingRows = await database
      .select({
        id: tracks.id,
        filePath: tracks.filePath,
        fileMtime: tracks.fileMtime,
      })
      .from(tracks)
      .where(eq(tracks.folderId, folderId));

    const existingByPath = new Map(existingRows.map((row) => [row.filePath, row]));
    const seenPaths = new Set<string>();

    for (const filePath of audioFiles) {
      seenPaths.add(filePath);
      currentScanStatus.currentFile = path.basename(filePath);

      let stat;
      try {
        stat = await fs.stat(filePath);
      } catch {
        currentScanStatus.processedFiles += 1;
        continue;
      }

      const fileMtime = Math.trunc(stat.mtimeMs);
      const existing = existingByPath.get(filePath);

      if (existing && existing.fileMtime === fileMtime) {
        currentScanStatus.processedFiles += 1;
        continue;
      }

      const indexed = await indexAudioFile(folderId, filePath, options);
      if (indexed) {
        if (existing) {
          updated += 1;
        } else {
          added += 1;
        }
      }

      currentScanStatus.processedFiles += 1;
    }

    const removedIds = existingRows
      .filter((row) => !seenPaths.has(row.filePath))
      .map((row) => row.id);

    if (removedIds.length > 0) {
      await database.delete(tracks).where(inArray(tracks.id, removedIds));
      removed = removedIds.length;
    }

    const remainingRows = await database
      .select({ id: tracks.id })
      .from(tracks)
      .where(eq(tracks.folderId, folderId));

    await database
      .update(folders)
      .set({
        trackCount: remainingRows.length,
        lastScannedAt: Date.now(),
      })
      .where(eq(folders.id, folderId));

    return { added, updated, removed };
  } finally {
    currentScanStatus = {
      status: 'idle',
      totalFiles: 0,
      processedFiles: 0,
    };
  }
}
