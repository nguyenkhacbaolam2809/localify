import type { FastifyInstance } from 'fastify';
import type {
  ApiError,
  YtDownloadJob,
  YtHealthResponse,
  YtSearchResult,
} from '@localify/shared';
import {
  cancelYouTubeDownload,
  checkYtDependencies,
  fetchOrCachedThumbnail,
  getDownloadJob,
  searchYouTube,
  startYouTubeDownload,
  subscribeDownloadJob,
  unsubscribeDownloadJob,
  validateThumbnailUrl,
  YtServiceError,
} from '../services/youtube.js';
import { isPlainObject } from '../utils/validation.js';
import { DEFAULT_COVER_SVG } from './covers.js';

interface SearchQuery {
  q?: string;
}

interface ThumbnailQuery {
  url?: string;
}

interface DownloadBody {
  url?: unknown;
  title?: unknown;
  targetFolderId?: unknown;
}

interface JobParams {
  jobId: string;
}

export async function youtubeRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Reply: YtHealthResponse | ApiError }>('/api/yt/health', async (request, reply) => {
    try {
      return await checkYtDependencies();
    } catch (err) {
      request.log.error(err, 'Failed to check YouTube dependencies');
      return reply.code(500).send({ error: 'Không thể kiểm tra yt-dlp/ffmpeg', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.get<{
    Querystring: ThumbnailQuery;
  }>('/api/yt/thumbnail', async (request, reply) => {
    const rawUrl = typeof request.query?.url === 'string' ? request.query.url : '';
    const validatedUrl = validateThumbnailUrl(rawUrl);
    if (!validatedUrl) {
      return reply.code(400).send({ error: 'URL thumbnail không hợp lệ', code: 'INVALID_URL' });
    }

    const cached = await fetchOrCachedThumbnail(validatedUrl);
    if (!cached) {
      return reply
        .header('Content-Type', 'image/svg+xml')
        .header('Cache-Control', 'no-store')
        .send(DEFAULT_COVER_SVG);
    }

    return reply
      .header('Content-Type', cached.mimeType)
      .header('Cache-Control', 'public, max-age=86400')
      .send(cached.buffer);
  });

  fastify.get<{
    Querystring: SearchQuery;
    Reply: { results: YtSearchResult[] } | ApiError;
  }>('/api/yt/search', async (request, reply) => {
    const q = typeof request.query?.q === 'string' ? request.query.q.trim() : '';
    if (!q) {
      return reply.code(400).send({ error: 'Từ khóa tìm kiếm không được để trống', code: 'EMPTY_QUERY' });
    }

    try {
      const results = await searchYouTube(q);
      return { results };
    } catch (err: unknown) {
      if (err instanceof YtServiceError) {
        return reply.code(err.statusCode).send({ error: err.message, code: err.code });
      }
      return reply.code(500).send({
        error: err instanceof Error ? err.message : 'Lỗi tìm kiếm YouTube',
        code: 'YT_FAILED',
      });
    }
  });

  fastify.post<{
    Body: DownloadBody;
    Reply: { job: YtDownloadJob } | ApiError;
  }>('/api/yt/download', async (request, reply) => {
    if (!isPlainObject(request.body) || typeof request.body.url !== 'string') {
      return reply.code(400).send({ error: 'Thiếu URL bài hát hợp lệ', code: 'INVALID_URL' });
    }

    const url = request.body.url.trim();
    if (!url) {
      return reply.code(400).send({ error: 'Thiếu URL bài hát', code: 'INVALID_URL' });
    }

    const rawTitle = request.body.title;
    if (rawTitle !== undefined && typeof rawTitle !== 'string') {
      return reply.code(400).send({ error: 'Tiêu đề bài hát không hợp lệ', code: 'INVALID_TITLE' });
    }

    const rawFolderId = request.body.targetFolderId;
    if (
      rawFolderId !== undefined &&
      (typeof rawFolderId !== 'number' || !Number.isInteger(rawFolderId) || rawFolderId <= 0)
    ) {
      return reply.code(400).send({ error: 'targetFolderId không hợp lệ', code: 'INVALID_FOLDER_ID' });
    }

    try {
      const job = await startYouTubeDownload({
        url,
        title: typeof rawTitle === 'string' ? rawTitle : undefined,
        targetFolderId: typeof rawFolderId === 'number' ? rawFolderId : undefined,
      });
      return reply.code(202).send({ job });
    } catch (err: unknown) {
      if (err instanceof YtServiceError) {
        return reply.code(err.statusCode).send({ error: err.message, code: err.code });
      }
      return reply.code(500).send({
        error: err instanceof Error ? err.message : 'Không thể bắt đầu tải MP3',
        code: 'YT_DOWNLOAD_FAILED',
      });
    }
  });

  fastify.get<{ Params: JobParams }>('/api/yt/progress/:jobId', async (request, reply) => {
    const { jobId } = request.params;
    const existing = getDownloadJob(jobId);
    if (!existing) {
      return reply.code(404).send({ error: 'Không tìm thấy tiến trình tải', code: 'NOT_FOUND' });
    }

    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const keepAlive = setInterval(() => {
      if (!reply.raw.writableEnded) {
        reply.raw.write(': keepalive\n\n');
      }
    }, 15000);
    keepAlive.unref();

    const cleanup = () => {
      clearInterval(keepAlive);
      unsubscribeDownloadJob(jobId, reply.raw);
    };

    request.raw.on('close', cleanup);
    reply.raw.on('close', cleanup);

    subscribeDownloadJob(jobId, reply.raw);
    if (reply.raw.writableEnded) {
      cleanup();
    }
  });

  fastify.delete<{
    Params: JobParams;
    Reply: { success: true } | ApiError;
  }>('/api/yt/download/:jobId', async (request, reply) => {
    try {
      const ok = await cancelYouTubeDownload(request.params.jobId);
      if (!ok) {
        return reply.code(404).send({ error: 'Không tìm thấy tiến trình tải', code: 'NOT_FOUND' });
      }
      return { success: true };
    } catch (err) {
      request.log.error(err, 'Failed to cancel YouTube download');
      return reply.code(500).send({ error: 'Không thể hủy tiến trình tải', code: 'INTERNAL_ERROR' });
    }
  });
}
