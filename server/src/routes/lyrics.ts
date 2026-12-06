import fsp from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import { eq } from 'drizzle-orm';
import type { ApiError, LyricsLine, LyricsResponse } from '@localify/shared';
import { db as defaultDb } from '../db/index.js';
import { tracks } from '../db/schema.js';
import { parsePositiveInt } from '../utils/validation.js';

const TIMESTAMP_RE = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;
const OFFSET_RE = /^\[offset:([+-]?\d+)\]$/i;
const META_RE = /^\[[a-zA-Z]+:.*\]$/;

export function parseLrcContent(raw: string): LyricsResponse {
  const lines: LyricsLine[] = [];
  const plainLines: string[] = [];
  let offsetMs = 0;

  for (const rawLine of raw.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = OFFSET_RE.exec(trimmed);
    if (offsetMatch) {
      offsetMs = Number(offsetMatch[1]) || 0;
      continue;
    }

    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    TIMESTAMP_RE.lastIndex = 0;
    while ((match = TIMESTAMP_RE.exec(trimmed)) !== null) {
      const mins = Number(match[1]);
      const secs = Number(match[2]);
      const fracStr = match[3] ?? '0';
      const ms = Number(fracStr.padEnd(3, '0').slice(0, 3));
      timestamps.push(mins * 60 + secs + ms / 1000);
    }

    const text = trimmed.replace(TIMESTAMP_RE, '').trim();
    if (timestamps.length > 0) {
      for (const time of timestamps) {
        lines.push({ time, text });
      }
    } else if (!META_RE.test(trimmed)) {
      plainLines.push(trimmed);
    }
  }

  if (lines.length > 0) {
    lines.sort((a, b) => a.time - b.time);
    return { synced: true, offsetMs, lines };
  }

  return {
    synced: false,
    offsetMs: 0,
    lines: plainLines.map((text) => ({ time: 0, text })),
  };
}

interface LyricsParams {
  id: string;
}

export async function lyricsRoutes(
  fastify: FastifyInstance,
  options: { db?: typeof defaultDb } = {},
): Promise<void> {
  const database = options.db ?? defaultDb;

  fastify.get<{ Params: LyricsParams; Reply: LyricsResponse | ApiError }>(
    '/api/tracks/:id/lyrics',
    async (request, reply) => {
      const trackId = parsePositiveInt(request.params.id);
      if (!trackId) {
        return reply.code(400).send({ error: 'ID bài hát không hợp lệ', code: 'INVALID_ID' });
      }

      try {
        const [track] = await database
          .select({ hasLrc: tracks.hasLrc, lrcPath: tracks.lrcPath })
          .from(tracks)
          .where(eq(tracks.id, trackId))
          .limit(1);

        if (!track) {
          return reply.code(404).send({ error: 'Không tìm thấy bài hát', code: 'NOT_FOUND' });
        }

        if (!track.hasLrc || !track.lrcPath) {
          return reply.code(404).send({ error: 'Bài hát chưa có file lời .lrc', code: 'NO_LYRICS' });
        }

        try {
          const raw = await fsp.readFile(track.lrcPath, 'utf8');
          return parseLrcContent(raw);
        } catch {
          return reply.code(404).send({ error: 'Không thể đọc file lời .lrc', code: 'NO_LYRICS' });
        }
      } catch (err) {
        request.log.error(err, 'Failed to fetch lyrics');
        return reply.code(500).send({ error: 'Lỗi khi tải lời bài hát', code: 'INTERNAL_ERROR' });
      }
    },
  );
}
