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
  getDownloadJob,
  searchYouTube,
  startYouTubeDownload,
  subscribeDownloadJob,
  unsubscribeDownloadJob,
  YtServiceError,
} from '../services/youtube.js';

interface SearchQuery {
  q?: string;
}

interface DownloadBody {
  url?: string;
  title?: string;
  targetFolderId?: number;
}

interface JobParams {
  jobId: string;
}

export async function youtubeRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Reply: YtHealthResponse }>('/api/yt/health', async () => {
    return checkYtDependencies();
  });

  fastify.get<{
    Querystring: SearchQuery;
    Reply: { results: YtSearchResult[] } | ApiError;
  }>('/api/yt/search', async (request, reply) => {
    const q = request.query?.q?.trim();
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
    const url = request.body?.url?.trim();
    if (!url) {
      return reply.code(400).send({ error: 'Thiếu URL bài hát', code: 'INVALID_URL' });
    }

    try {
      const job = await startYouTubeDownload({
        url,
        title: request.body?.title,
        targetFolderId: request.body?.targetFolderId,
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
    const ok = await cancelYouTubeDownload(request.params.jobId);
    if (!ok) {
      return reply.code(404).send({ error: 'Không tìm thấy tiến trình tải', code: 'NOT_FOUND' });
    }
    return { success: true };
  });
}
