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
import { DATA_DIR, db as defaultDb } from '../db/index.js';
import { folders, tracks } from '../db/schema.js';
import { indexAudioFile } from './scanner.js';

export const DEFAULT_YT_DOWNLOADS_DIR = path.join(DATA_DIR, 'downloads');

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
        child.kill('SIGKILL');
        resolve({ available: false, firstLine: null });
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString('utf8');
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
      { shell: false },
    );

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        child.kill('SIGKILL');
        reject(new YtServiceError('Tìm kiếm YouTube quá thời gian (15s)', 'YT_TIMEOUT', 504));
      }
    }, timeoutMs);

    child.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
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
  process: ChildProcess | null;
  subscribers: Set<ServerResponse>;
  trackedPaths: Set<string>;
  finalFilePath: string | null;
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

  if (firstFolder && fs.existsSync(firstFolder.path)) {
    return { id: firstFolder.id, path: firstFolder.path };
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

async function cleanupPartialFiles(trackedPaths: Set<string>): Promise<void> {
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

export async function startYouTubeDownload(params: {
  url: string;
  title?: string;
  targetFolderId?: number;
}): Promise<YtDownloadJob> {
  const validUrl = validateYouTubeUrl(params.url);
  if (!validUrl) {
    throw new YtServiceError('URL YouTube không hợp lệ', 'INVALID_URL', 400);
  }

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

  const folder = await resolveTargetFolder(params.targetFolderId);
  const jobId = crypto.randomUUID();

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
    process: null,
    subscribers: new Set(),
    trackedPaths: new Set(),
    finalFilePath: null,
    killTimer: null,
    cleanupTimer: null,
  };

  jobs.set(jobId, job);

  const outputTemplate = path.join(folder.path, '%(title).120B.%(ext)s');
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

  const child = spawn('yt-dlp', args, { shell: false });
  job.process = child;
  job.data.status = 'downloading';

  let stdoutBuffer = '';
  let stderrBuffer = '';

  const handleLine = (line: string) => {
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
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() ?? '';
    for (const line of lines) {
      handleLine(line);
    }
  });

  child.stderr?.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    stderrBuffer += text;
    for (const line of text.split(/\r?\n/)) {
      handleLine(line);
    }
  });

  child.on('error', (err) => {
    if (job.killTimer) {
      clearTimeout(job.killTimer);
      job.killTimer = null;
    }
    job.process = null;
    if (job.data.status === 'cancelled') return;
    job.data.status = 'error';
    job.data.error = err.message;
    emitJobEvent(job, 'error');
  });

  child.on('close', async (code) => {
    if (job.killTimer) {
      clearTimeout(job.killTimer);
      job.killTimer = null;
    }
    job.process = null;

    if (stdoutBuffer.trim()) {
      handleLine(stdoutBuffer);
    }

    if (job.data.status === 'cancelled') {
      await cleanupPartialFiles(job.trackedPaths);
      emitJobEvent(job, 'cancelled');
      return;
    }

    if (code !== 0) {
      await cleanupPartialFiles(job.trackedPaths);
      job.data.status = 'error';
      job.data.error = stderrBuffer.trim().split(/\r?\n/).pop() || `Tải thất bại (mã ${code})`;
      emitJobEvent(job, 'error');
      return;
    }

    try {
      const mp3Path = job.finalFilePath;
      let indexedTrack: Track | null = null;

      if (mp3Path && fs.existsSync(mp3Path)) {
        indexedTrack = await indexAudioFile(job.folderId, mp3Path);
        const remaining = await defaultDb
          .select({ id: tracks.id })
          .from(tracks)
          .where(eq(tracks.folderId, job.folderId));
        await defaultDb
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

  job.data.status = 'cancelled';
  const child = job.process;
  if (child && !child.killed) {
    child.kill('SIGTERM');
    job.killTimer = setTimeout(() => {
      if (!child.killed) {
        child.kill('SIGKILL');
      }
    }, 1500);
    job.killTimer.unref();
  } else {
    await cleanupPartialFiles(job.trackedPaths);
    emitJobEvent(job, 'cancelled');
  }

  return true;
}

/**
 * Kills all active yt-dlp child processes and clears timers during server shutdown.
 */
export function shutdownAllYtJobs(): void {
  for (const job of jobs.values()) {
    if (job.killTimer) {
      clearTimeout(job.killTimer);
      job.killTimer = null;
    }
    if (job.cleanupTimer) {
      clearTimeout(job.cleanupTimer);
      job.cleanupTimer = null;
    }
    if (job.process && !job.process.killed) {
      job.process.kill('SIGKILL');
    }
    for (const res of job.subscribers) {
      if (!res.writableEnded) res.end();
    }
    job.subscribers.clear();
  }
  jobs.clear();
}
