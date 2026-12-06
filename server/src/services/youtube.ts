import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import { asc, eq } from 'drizzle-orm';
import type {
  Track,
  YtDownloadJob,
  YtHealthResponse,
  YtJobStatus,
  YtSearchResult,
} from '@localify/shared';
import { CACHE_DIR, DATA_DIR, db as defaultDb } from '../db/index.js';
import { folders, tracks } from '../db/schema.js';
import { indexAudioFile } from './scanner.js';

export const DEFAULT_YT_DOWNLOADS_DIR = path.join(DATA_DIR, 'downloads');
export const YT_THUMBS_CACHE_DIR = path.join(CACHE_DIR, 'yt-thumbs');
const DEFAULT_DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_LINE_BUFFER_CHARS = 16 * 1024;
const MAX_STDERR_LINES = 50;
const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;

const ALLOWED_THUMBNAIL_HOSTS = new Set([
  'i.ytimg.com',
  'i9.ytimg.com',
  's.ytimg.com',
  'yt3.ggpht.com',
  'lh3.googleusercontent.com',
]);

const MIME_TO_THUMB_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const THUMB_EXT_TO_MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

export class YtServiceError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number = 500,
  ) {
    super(message);
    this.name = 'YtServiceError';
  }
}

function killProcessTree(child: ChildProcess | null, signal: NodeJS.Signals): void {
  if (!child) return;
  if (process.platform !== 'win32' && typeof child.pid === 'number' && child.pid > 0) {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch {
      // Fall back to direct child kill if process group already gone
    }
  }
  if (!child.killed) {
    try {
      child.kill(signal);
    } catch {
      // Ignore already exited process
    }
  }
}

function checkBinary(
  cmd: string,
  args: string[],
  timeoutMs = 3000,
): Promise<{ available: boolean; firstLine: string | null }> {
  return new Promise((resolve) => {
    let settled = false;
    let output = '';
    const child = spawn(cmd, args, { shell: false });

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        killProcessTree(child, 'SIGKILL');
        resolve({ available: false, firstLine: null });
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (output.length < MAX_LINE_BUFFER_CHARS) {
        output += chunk.toString('utf8');
      }
    });

    child.on('error', () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ available: false, firstLine: null });
      }
    });

    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        if (code === 0) {
          const firstLine = output.split(/\r?\n/)[0]?.trim() || null;
          resolve({ available: true, firstLine });
        } else {
          resolve({ available: false, firstLine: null });
        }
      }
    });
  });
}

/**
 * Checks whether yt-dlp and ffmpeg binaries are installed and executable on this system.
 */
export async function checkYtDependencies(): Promise<YtHealthResponse> {
  const [ytDlpRes, ffmpegRes] = await Promise.all([
    checkBinary('yt-dlp', ['--version']),
    checkBinary('ffmpeg', ['-version']),
  ]);

  return {
    ytDlp: ytDlpRes.available,
    ffmpeg: ffmpegRes.available,
    ytDlpVersion: ytDlpRes.firstLine,
    ready: ytDlpRes.available && ffmpegRes.available,
  };
}

interface RawYtFlatEntry {
  id?: string;
  title?: string;
  channel?: string;
  uploader?: string;
  duration?: number | null;
  thumbnail?: string | null;
  thumbnails?: Array<{ url?: string }>;
  url?: string;
  webpage_url?: string;
}

/**
 * Parses newline-delimited JSON output from `yt-dlp --dump-json --flat-playlist`.
 */
export function parseYtSearchOutput(stdout: string): YtSearchResult[] {
  const results: YtSearchResult[] = [];

  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.startsWith('{')) continue;

    let parsed: RawYtFlatEntry;
    try {
      parsed = JSON.parse(line) as RawYtFlatEntry;
    } catch {
      continue;
    }

    const id = parsed.id?.trim();
    if (!id) continue;

    const thumbnail =
      parsed.thumbnail?.trim() ||
      parsed.thumbnails?.[parsed.thumbnails.length - 1]?.url?.trim() ||
      `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

    const url =
      parsed.webpage_url?.trim() ||
      (parsed.url?.startsWith('http') ? parsed.url : `https://www.youtube.com/watch?v=${id}`);

    results.push({
      id,
      title: parsed.title?.trim() || 'Untitled Video',
      channel: parsed.channel?.trim() || parsed.uploader?.trim() || 'Unknown Channel',
      duration: typeof parsed.duration === 'number' && Number.isFinite(parsed.duration) ? parsed.duration : 0,
      thumbnail,
      url,
    });
  }

  return results;
}

export interface ParsedYtProgress {
  progress?: number;
  status?: 'downloading' | 'processing';
  destinationPath?: string;
}

const PROGRESS_PCT_RE = /\[download\]\s+(\d+(?:\.\d+)?)%/i;
const DOWNLOAD_DEST_RE = /\[download\]\s+Destination:\s+(.+)$/;
const EXTRACT_DEST_RE = /\[ExtractAudio\]\s+Destination:\s+(.+)$/;

/**
 * Parses a single stdout/stderr line from `yt-dlp --newline` for download progress and file paths.
 */
export function parseYtProgressLine(line: string): ParsedYtProgress {
  const trimmed = line.trim();
  if (!trimmed) return {};

  const pctMatch = PROGRESS_PCT_RE.exec(trimmed);
  if (pctMatch) {
    const pct = Math.max(0, Math.min(100, Number(pctMatch[1])));
    return {
      progress: Number.isFinite(pct) ? pct : undefined,
      status: 'downloading',
    };
  }

  if (
    trimmed.startsWith('[ExtractAudio]') ||
    trimmed.startsWith('[ffmpeg]') ||
    trimmed.startsWith('[EmbedThumbnail]') ||
    trimmed.startsWith('[Metadata]')
  ) {
    const extractMatch = EXTRACT_DEST_RE.exec(trimmed);
    return {
      status: 'processing',
      destinationPath: extractMatch ? extractMatch[1].trim() : undefined,
    };
  }

  const dlDestMatch = DOWNLOAD_DEST_RE.exec(trimmed);
  if (dlDestMatch) {
    return {
      status: 'downloading',
      destinationPath: dlDestMatch[1].trim(),
    };
  }

  return {};
}

export function validateYouTubeUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be'
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function validateThumbnailUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_THUMBNAIL_HOSTS.has(host)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function fetchOrCachedThumbnail(
  validatedUrl: string,
  cacheDir = YT_THUMBS_CACHE_DIR,
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const hash = crypto.createHash('sha256').update(validatedUrl).digest('hex');

  try {
    await fsp.mkdir(cacheDir, { recursive: true });
    for (const [ext, mimeType] of Object.entries(THUMB_EXT_TO_MIME)) {
      const candidate = path.join(cacheDir, `${hash}${ext}`);
      try {
        const buffer = await fsp.readFile(candidate);
        return { buffer, mimeType };
      } catch {
        // Cache miss
      }
    }

    const res = await fetch(validatedUrl, {
      signal: AbortSignal.timeout(3000),
      redirect: 'error',
    });
    if (!res.ok) return null;

    const rawMime = (res.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
    const ext = MIME_TO_THUMB_EXT[rawMime];
    if (!ext) return null;

    const contentLength = Number(res.headers.get('content-length') ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_THUMBNAIL_BYTES) {
      return null;
    }

    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_THUMBNAIL_BYTES) {
      return null;
    }

    const buffer = Buffer.from(arrayBuffer);
    await fsp.writeFile(path.join(cacheDir, `${hash}${ext}`), buffer).catch(() => {
      // Ignore cache write errors
    });
    return { buffer, mimeType: THUMB_EXT_TO_MIME[ext] ?? 'image/jpeg' };
  } catch {
    return null;
  }
}

/**
 * Searches YouTube via `yt-dlp` using `spawn` with argument arrays (no shell interpolation).
 */
export function searchYouTube(keyword: string, timeoutMs = 15000): Promise<YtSearchResult[]> {
  const cleanQuery = keyword.trim();
  if (!cleanQuery) {
    return Promise.resolve([]);
  }

  return new Promise((resolve, reject) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const child = spawn(
      'yt-dlp',
      [`ytsearch10:${cleanQuery}`, '--dump-json', '--flat-playlist', '--no-warnings'],
      { shell: false, detached: process.platform !== 'win32' },
    );

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        killProcessTree(child, 'SIGKILL');
        reject(new YtServiceError('Tìm kiếm YouTube quá thời gian (15s)', 'YT_TIMEOUT', 504));
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      if (stdout.length < 512 * 1024) {
        stdout += chunk.toString('utf8');
      }
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < MAX_LINE_BUFFER_CHARS) {
        stderr += chunk.toString('utf8');
      }
    });

    child.on('error', (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err.code === 'ENOENT') {
        reject(new YtServiceError('Chưa cài đặt yt-dlp trên máy chủ', 'YT_NOT_INSTALLED', 503));
      } else {
        reject(new YtServiceError(err.message, 'YT_FAILED', 500));
      }
    });

    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (code === 0) {
        resolve(parseYtSearchOutput(stdout));
        return;
      }

      const lowerErr = stderr.toLowerCase();
      if (
        lowerErr.includes('network is unreachable') ||
        lowerErr.includes('failed to resolve') ||
        lowerErr.includes('name or service not known') ||
        lowerErr.includes('temporary failure in name resolution') ||
        lowerErr.includes('urlopen error') ||
        lowerErr.includes('unable to download')
      ) {
        reject(
          new YtServiceError(
            'Không có kết nối Internet hoặc không thể truy cập YouTube',
            'YT_NETWORK_ERROR',
            503,
          ),
        );
        return;
      }

      reject(
        new YtServiceError(
          stderr.trim() || `yt-dlp thoát với mã ${code ?? 'unknown'}`,
          'YT_FAILED',
          500,
        ),
      );
    });
  });
}

interface InternalJob {
  data: YtDownloadJob;
  folderId: number;
  targetDir: string;
  stagingDir: string;
  process: ChildProcess | null;
  subscribers: Set<ServerResponse>;
  trackedPaths: Set<string>;
  finalFilePath: string | null;
  cancelRequested: boolean;
  timedOut: boolean;
  downloadTimer: NodeJS.Timeout | null;
  killTimer: NodeJS.Timeout | null;
  cleanupTimer: NodeJS.Timeout | null;
}

const jobs = new Map<string, InternalJob>();

const TERMINAL_STATUSES = new Set<YtJobStatus>(['completed', 'error', 'cancelled']);

function emitJobEvent(job: InternalJob, eventName?: string): void {
  const event = eventName ?? job.data.status;
  const payload = `event: ${event}\ndata: ${JSON.stringify(job.data)}\n\n`;

  for (const res of job.subscribers) {
    if (!res.writableEnded) {
      res.write(payload);
      if (TERMINAL_STATUSES.has(job.data.status)) {
        res.end();
      }
    }
  }

  if (TERMINAL_STATUSES.has(job.data.status)) {
    job.subscribers.clear();
    if (!job.cleanupTimer) {
      job.cleanupTimer = setTimeout(() => {
        jobs.delete(job.data.jobId);
      }, 5 * 60 * 1000);
      job.cleanupTimer.unref();
    }
  }
}

async function resolveTargetFolder(
  targetFolderId?: number,
  database = defaultDb,
): Promise<{ id: number; path: string }> {
  if (typeof targetFolderId === 'number' && Number.isInteger(targetFolderId) && targetFolderId > 0) {
    const [folder] = await database
      .select()
      .from(folders)
      .where(eq(folders.id, targetFolderId))
      .limit(1);
    if (!folder) {
      throw new YtServiceError('Thư mục đích không tồn tại', 'FOLDER_NOT_FOUND', 404);
    }
    await fsp.mkdir(folder.path, { recursive: true });
    return { id: folder.id, path: folder.path };
  }

  const [firstFolder] = await database
    .select()
    .from(folders)
    .orderBy(asc(folders.id))
    .limit(1);

  if (firstFolder) {
    try {
      const stat = await fsp.stat(firstFolder.path);
      if (stat.isDirectory()) {
        return { id: firstFolder.id, path: firstFolder.path };
      }
    } catch {
      // Fall back to default folder
    }
  }

  await fsp.mkdir(DEFAULT_YT_DOWNLOADS_DIR, { recursive: true });
  const [existingDefault] = await database
    .select()
    .from(folders)
    .where(eq(folders.path, DEFAULT_YT_DOWNLOADS_DIR))
    .limit(1);

  if (existingDefault) {
    return { id: existingDefault.id, path: existingDefault.path };
  }

  const [created] = await database
    .insert(folders)
    .values({
      path: DEFAULT_YT_DOWNLOADS_DIR,
      name: 'YouTube Downloads',
      trackCount: 0,
      lastScannedAt: null,
      createdAt: Date.now(),
    })
    .returning();

  return { id: created.id, path: created.path };
}

async function cleanupPartialFiles(trackedPaths: Set<string>, stagingDir?: string): Promise<void> {
  if (stagingDir) {
    await fsp.rm(stagingDir, { recursive: true, force: true }).catch(() => {
      // Ignore staging cleanup errors
    });
  }

  for (const filePath of trackedPaths) {
    const dir = path.dirname(filePath);
    const base = path.basename(filePath, path.extname(filePath));
    try {
      const entries = await fsp.readdir(dir);
      for (const name of entries) {
        if (
          name.startsWith(base) &&
          (name.endsWith('.part') || name.endsWith('.ytdl') || name.endsWith('.temp'))
        ) {
          await fsp.rm(path.join(dir, name), { force: true });
        }
      }
      await fsp.rm(`${filePath}.part`, { force: true });
      await fsp.rm(`${filePath}.ytdl`, { force: true });
    } catch {
      // Ignore cleanup errors
    }
  }
}

async function resolveFinalStagingMp3(job: InternalJob): Promise<string | null> {
  if (job.finalFilePath) {
    try {
      await fsp.access(job.finalFilePath);
      return job.finalFilePath;
    } catch {
      // Fallback to scanning stagingDir
    }
  }

  try {
    const entries = await fsp.readdir(job.stagingDir, { withFileTypes: true });
    const mp3 = entries.find((e) => e.isFile() && e.name.toLowerCase().endsWith('.mp3'));
    return mp3 ? path.join(job.stagingDir, mp3.name) : null;
  } catch {
    return null;
  }
}

async function moveFileSafe(srcPath: string, destDir: string): Promise<string> {
  const ext = path.extname(srcPath);
  const base = path.basename(srcPath, ext);
  let candidate = path.join(destDir, `${base}${ext}`);
  let suffix = 1;

  while (true) {
    try {
      await fsp.access(candidate);
      candidate = path.join(destDir, `${base} (${suffix++})${ext}`);
    } catch {
      break;
    }
  }

  try {
    await fsp.rename(srcPath, candidate);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'EXDEV') {
      await fsp.copyFile(srcPath, candidate);
      await fsp.rm(srcPath, { force: true });
    } else {
      throw err;
    }
  }

  return candidate;
}

export interface StartYouTubeDownloadOptions {
  downloadTimeoutMs?: number;
  spawnFn?: typeof spawn;
  skipDependencyCheck?: boolean;
  db?: typeof defaultDb;
  coversDir?: string;
}

export async function startYouTubeDownload(
  params: {
    url: string;
    title?: string;
    targetFolderId?: number;
  },
  options: StartYouTubeDownloadOptions = {},
): Promise<YtDownloadJob> {
  const validUrl = validateYouTubeUrl(params.url);
  if (!validUrl) {
    throw new YtServiceError('URL YouTube không hợp lệ', 'INVALID_URL', 400);
  }

  if (!options.skipDependencyCheck) {
    const health = await checkYtDependencies();
    if (!health.ytDlp || !health.ffmpeg) {
      const missing = [!health.ytDlp && 'yt-dlp', !health.ffmpeg && 'ffmpeg']
        .filter(Boolean)
        .join(' và ');
      throw new YtServiceError(
        `Thiếu công cụ hệ thống: ${missing}. Vui lòng cài đặt để chuyển đổi MP3.`,
        'MISSING_DEPENDENCY',
        503,
      );
    }
  }

  const database = options.db ?? defaultDb;
  const folder = await resolveTargetFolder(params.targetFolderId, database);
  const jobId = crypto.randomUUID();
  const stagingDir = path.join(folder.path, `.localify-yt-${jobId}`);
  await fsp.mkdir(stagingDir, { recursive: true });

  const job: InternalJob = {
    data: {
      jobId,
      url: validUrl,
      title: params.title?.trim() || 'YouTube Audio',
      status: 'queued',
      progress: 0,
    },
    folderId: folder.id,
    targetDir: folder.path,
    stagingDir,
    process: null,
    subscribers: new Set(),
    trackedPaths: new Set(),
    finalFilePath: null,
    cancelRequested: false,
    timedOut: false,
    downloadTimer: null,
    killTimer: null,
    cleanupTimer: null,
  };

  jobs.set(jobId, job);

  const outputTemplate = path.join(stagingDir, '%(title).120B.%(ext)s');
  const args = [
    '-x',
    '--audio-format',
    'mp3',
    '--audio-quality',
    '0',
    '--embed-thumbnail',
    '--add-metadata',
    '--newline',
    '--no-simulate',
    '--print',
    'after_move:filepath',
    '-o',
    outputTemplate,
    validUrl,
  ];

  const spawnImpl = options.spawnFn ?? spawn;
  const child = spawnImpl('yt-dlp', args, {
    shell: false,
    detached: process.platform !== 'win32',
  });
  job.process = child;
  job.data.status = 'downloading';

  const timeoutMs = options.downloadTimeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS;
  if (timeoutMs > 0) {
    job.downloadTimer = setTimeout(() => {
      if (job.cancelRequested || job.timedOut || TERMINAL_STATUSES.has(job.data.status)) return;
      job.timedOut = true;
      job.data.error = 'Quá thời gian tải từ YouTube';
      if (job.process) {
        killProcessTree(job.process, 'SIGTERM');
        job.killTimer = setTimeout(() => {
          killProcessTree(job.process, 'SIGKILL');
        }, 1500);
        job.killTimer.unref();
      }
    }, timeoutMs);
    job.downloadTimer.unref();
  }

  let stdoutBuffer = '';
  let stderrLineBuffer = '';
  const recentStderrLines: string[] = [];

  const recordStderrLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    recentStderrLines.push(trimmed);
    if (recentStderrLines.length > MAX_STDERR_LINES) {
      recentStderrLines.shift();
    }
  };

  const handleLine = (line: string) => {
    if (job.cancelRequested || job.timedOut || TERMINAL_STATUSES.has(job.data.status)) return;
    const trimmed = line.trim();
    if (!trimmed) return;

    // `--print after_move:filepath` outputs the exact final MP3 path without bracket prefixes
    if (!trimmed.startsWith('[') && trimmed.toLowerCase().endsWith('.mp3')) {
      job.finalFilePath = trimmed;
      job.trackedPaths.add(trimmed);
      return;
    }

    const parsed = parseYtProgressLine(trimmed);
    if (parsed.destinationPath) {
      job.trackedPaths.add(parsed.destinationPath);
      if (parsed.destinationPath.toLowerCase().endsWith('.mp3')) {
        job.finalFilePath = parsed.destinationPath;
      }
    }

    let changed = false;
    if (parsed.progress !== undefined && parsed.progress !== job.data.progress) {
      job.data.progress = parsed.progress;
      changed = true;
    }
    if (parsed.status && parsed.status !== job.data.status) {
      job.data.status = parsed.status;
      changed = true;
    }

    if (changed) {
      emitJobEvent(job, 'progress');
    }
  };

  child.stdout?.on('data', (chunk: Buffer) => {
    stdoutBuffer += chunk.toString('utf8');
    if (stdoutBuffer.length > MAX_LINE_BUFFER_CHARS) {
      stdoutBuffer = stdoutBuffer.slice(-MAX_LINE_BUFFER_CHARS);
    }
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() ?? '';
    for (const line of lines) {
      handleLine(line);
    }
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    stderrLineBuffer += chunk.toString('utf8');
    if (stderrLineBuffer.length > MAX_LINE_BUFFER_CHARS) {
      stderrLineBuffer = stderrLineBuffer.slice(-MAX_LINE_BUFFER_CHARS);
    }
    const lines = stderrLineBuffer.split(/\r?\n/);
    stderrLineBuffer = lines.pop() ?? '';
    for (const line of lines) {
      recordStderrLine(line);
      handleLine(line);
    }
  });

  const clearTimers = () => {
    if (job.downloadTimer) {
      clearTimeout(job.downloadTimer);
      job.downloadTimer = null;
    }
    if (job.killTimer) {
      clearTimeout(job.killTimer);
      job.killTimer = null;
    }
  };

  child.on('error', async (err) => {
    clearTimers();
    job.process = null;
    await cleanupPartialFiles(job.trackedPaths, job.stagingDir);
    if (job.cancelRequested) {
      job.data.status = 'cancelled';
      emitJobEvent(job, 'cancelled');
      return;
    }
    job.data.status = 'error';
    job.data.error = err.message;
    emitJobEvent(job, 'error');
  });

  child.on('close', async (code) => {
    clearTimers();
    job.process = null;

    if (stdoutBuffer.trim()) {
      handleLine(stdoutBuffer);
      stdoutBuffer = '';
    }
    if (stderrLineBuffer.trim()) {
      recordStderrLine(stderrLineBuffer);
      handleLine(stderrLineBuffer);
      stderrLineBuffer = '';
    }

    if (job.cancelRequested) {
      await cleanupPartialFiles(job.trackedPaths, job.stagingDir);
      job.data.status = 'cancelled';
      emitJobEvent(job, 'cancelled');
      return;
    }

    if (job.timedOut || job.data.status === 'error') {
      await cleanupPartialFiles(job.trackedPaths, job.stagingDir);
      job.data.status = 'error';
      job.data.error = job.data.error || 'Quá thời gian tải từ YouTube';
      emitJobEvent(job, 'error');
      return;
    }

    if (code !== 0) {
      await cleanupPartialFiles(job.trackedPaths, job.stagingDir);
      job.data.status = 'error';
      job.data.error =
        recentStderrLines[recentStderrLines.length - 1] || `Tải thất bại (mã ${code})`;
      emitJobEvent(job, 'error');
      return;
    }

    try {
      const stagedMp3 = await resolveFinalStagingMp3(job);
      let indexedTrack: Track | null = null;

      if (stagedMp3) {
        const finalDestPath = await moveFileSafe(stagedMp3, job.targetDir);
        indexedTrack = await indexAudioFile(job.folderId, finalDestPath, {
          db: database,
          coversDir: options.coversDir,
        });
        const remaining = await database
          .select({ id: tracks.id })
          .from(tracks)
          .where(eq(tracks.folderId, job.folderId));
        await database
          .update(folders)
          .set({
            trackCount: remaining.length,
            lastScannedAt: Date.now(),
          })
          .where(eq(folders.id, job.folderId));
      }

      job.data.status = 'completed';
      job.data.progress = 100;
      if (indexedTrack) {
        job.data.track = indexedTrack;
      }
      emitJobEvent(job, 'completed');
    } catch (err: unknown) {
      job.data.status = 'error';
      job.data.error = err instanceof Error ? err.message : 'Lỗi khi lưu bài hát vào thư viện';
      emitJobEvent(job, 'error');
    } finally {
      await fsp.rm(job.stagingDir, { recursive: true, force: true }).catch(() => {
        // Ignore cleanup errors
      });
    }
  });

  return { ...job.data };
}

export function getDownloadJob(jobId: string): YtDownloadJob | null {
  const job = jobs.get(jobId);
  return job ? { ...job.data } : null;
}

export function subscribeDownloadJob(jobId: string, res: ServerResponse): boolean {
  const job = jobs.get(jobId);
  if (!job) return false;

  res.write(`event: ${job.data.status}\ndata: ${JSON.stringify(job.data)}\n\n`);
  if (TERMINAL_STATUSES.has(job.data.status)) {
    res.end();
    return true;
  }

  job.subscribers.add(res);
  return true;
}

export function unsubscribeDownloadJob(jobId: string, res: ServerResponse): void {
  const job = jobs.get(jobId);
  job?.subscribers.delete(res);
}

export async function cancelYouTubeDownload(jobId: string): Promise<boolean> {
  const job = jobs.get(jobId);
  if (!job) return false;

  if (TERMINAL_STATUSES.has(job.data.status)) {
    return true;
  }

  job.cancelRequested = true;
  if (job.downloadTimer) {
    clearTimeout(job.downloadTimer);
    job.downloadTimer = null;
  }

  const child = job.process;
  if (child && child.exitCode === null && !child.killed) {
    killProcessTree(child, 'SIGTERM');
    if (!job.killTimer) {
      job.killTimer = setTimeout(() => {
        if (child.exitCode === null) {
          killProcessTree(child, 'SIGKILL');
        }
      }, 1500);
      job.killTimer.unref();
    }
  } else {
    await cleanupPartialFiles(job.trackedPaths, job.stagingDir);
    job.data.status = 'cancelled';
    emitJobEvent(job, 'cancelled');
  }

  return true;
}

/**
 * Kills all active yt-dlp child process trees and clears timers/staging dirs during server shutdown.
 */
export function shutdownAllYtJobs(): void {
  for (const job of jobs.values()) {
    if (job.downloadTimer) {
      clearTimeout(job.downloadTimer);
      job.downloadTimer = null;
    }
    if (job.killTimer) {
      clearTimeout(job.killTimer);
      job.killTimer = null;
    }
    if (job.cleanupTimer) {
      clearTimeout(job.cleanupTimer);
      job.cleanupTimer = null;
    }
    if (job.process && job.process.exitCode === null) {
      killProcessTree(job.process, 'SIGKILL');
    }
    try {
      fs.rmSync(job.stagingDir, { recursive: true, force: true });
    } catch {
      // Ignore staging cleanup errors on shutdown
    }
    for (const res of job.subscribers) {
      if (!res.writableEnded) res.end();
    }
    job.subscribers.clear();
  }
  jobs.clear();
}
