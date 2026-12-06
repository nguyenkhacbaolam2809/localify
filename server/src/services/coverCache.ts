import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IPicture } from 'music-metadata';
import { COVERS_CACHE_DIR } from '../db/index.js';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const VALID_HASH_RE = /^[a-f0-9]{64}\.(jpg|png|webp)$/;

/**
 * Persists an embedded cover image to disk using its SHA-256 content hash for deduplication.
 */
export function saveCoverToCache(picture: IPicture, coversDir = COVERS_CACHE_DIR): string {
  fs.mkdirSync(coversDir, { recursive: true });
  const hash = crypto.createHash('sha256').update(picture.data).digest('hex');
  const ext = MIME_TO_EXT[picture.format.toLowerCase()] ?? '.jpg';
  const fileName = `${hash}${ext}`;
  const targetPath = path.join(coversDir, fileName);

  if (!fs.existsSync(targetPath)) {
    fs.writeFileSync(targetPath, picture.data);
  }

  return fileName;
}

/**
 * Resolves a validated cover cache hash to an on-disk path and MIME type, or null if invalid/missing.
 */
export function resolveCachedCover(
  coverHash: string,
  coversDir = COVERS_CACHE_DIR,
): { filePath: string; mimeType: string } | null {
  if (!VALID_HASH_RE.test(coverHash)) {
    return null;
  }

  const filePath = path.join(coversDir, coverHash);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  const ext = path.extname(coverHash).toLowerCase();
  return {
    filePath,
    mimeType: EXT_TO_MIME[ext] ?? 'image/jpeg',
  };
}
