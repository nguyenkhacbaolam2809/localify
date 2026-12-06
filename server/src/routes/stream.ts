import fs from 'node:fs';
import fsp from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { ApiError } from '@localify/shared';
import { db as defaultDb } from '../db/index.js';
import { tracks } from '../db/schema.js';
import { attachStreamCleanup, parsePositiveInt } from '../utils/validation.js';

export interface ParsedByteRange {
  start: number;
  end: number;
}

/**
 * Parses an HTTP Range header (e.g. "bytes=0-1023", "bytes=1024-", "bytes=-512").
 * Returns null if the header is syntactically invalid or unsatisfiable for totalSize.
 */
export function parseByteRange(rangeHeader: string, totalSize: number): ParsedByteRange | null {
  if (totalSize <= 0) return null;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;

  const [, startStr, endStr] = match;
  if (!startStr && !endStr) return null;

  let start: number;
  let end: number;

  if (!startStr) {
    // Suffix byte range: bytes=-500
    const suffixLength = Number(endStr);
    if (!Number.isFinite(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(0, totalSize - suffixLength);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    end = endStr ? Number(endStr) : totalSize - 1;
  }

  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    start >= totalSize ||
    end < start
  ) {
    return null;
  }

  return {
    start,
    end: Math.min(end, totalSize - 1),
  };
}

interface StreamParams {
  id: string;
}

export async function streamRoutes(
  fastify: FastifyInstance,
  options: { db?: typeof defaultDb } = {},
): Promise<void> {
  const database = options.db ?? defaultDb;

  fastify.get<{ Params: StreamParams; Reply: ApiError | NodeJS.ReadableStream }>(
    '/api/stream/:id',
    async (request, reply) => {
      const trackId = parsePositiveInt(request.params.id);
      if (!trackId) {
        return reply.code(400).send({ error: 'ID bài hát không hợp lệ', code: 'INVALID_ID' });
      }

      try {
        const [track] = await database
          .select()
          .from(tracks)
          .where(eq(tracks.id, trackId))
          .limit(1);

        if (!track) {
          return reply.code(404).send({ error: 'Không tìm thấy bài hát', code: 'NOT_FOUND' });
        }

        let stat;
        try {
          stat = await fsp.stat(track.filePath);
        } catch {
          return reply
            .code(404)
            .send({ error: 'File audio không còn tồn tại trên đĩa', code: 'FILE_MISSING' });
        }

        if (!stat.isFile()) {
          return reply
            .code(404)
            .send({ error: 'File audio không hợp lệ trên đĩa', code: 'FILE_MISSING' });
        }

        const fileSize = stat.size;
        const rangeHeader = request.headers.range;

        if (rangeHeader) {
          const range = parseByteRange(rangeHeader, fileSize);
          if (!range) {
            return reply
              .code(416)
              .header('Content-Range', `bytes */${fileSize}`)
              .send({ error: 'Range không hợp lệ', code: 'RANGE_NOT_SATISFIABLE' });
          }

          const chunkSize = range.end - range.start + 1;
          const stream = fs.createReadStream(track.filePath, {
            start: range.start,
            end: range.end,
          });
          attachStreamCleanup(stream, request, reply);

          return reply
            .code(206)
            .header('Content-Range', `bytes ${range.start}-${range.end}/${fileSize}`)
            .header('Accept-Ranges', 'bytes')
            .header('Content-Length', chunkSize)
            .header('Content-Type', track.mimeType)
            .send(stream);
        }

        const stream = fs.createReadStream(track.filePath);
        attachStreamCleanup(stream, request, reply);
        return reply
          .code(200)
          .header('Accept-Ranges', 'bytes')
          .header('Content-Length', fileSize)
          .header('Content-Type', track.mimeType)
          .send(stream);
      } catch (err) {
        request.log.error(err, 'Failed to stream track');
        return reply.code(500).send({ error: 'Lỗi khi phát file âm thanh', code: 'STREAM_ERROR' });
      }
    },
  );
}
