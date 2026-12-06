import type { FastifyInstance } from 'fastify';
import { desc, eq, sql } from 'drizzle-orm';
import type { ApiError, PlayHistoryItem, Track } from '@localify/shared';
import { db as defaultDb } from '../db/index.js';
import { playHistory, tracks } from '../db/schema.js';

export function mapTrackRow(row: typeof tracks.$inferSelect): Track {
  return {
    ...row,
    hasLrc: Boolean(row.hasLrc),
    isFavorite: Boolean(row.isFavorite),
  };
}

interface RecordHistoryBody {
  trackId?: number;
  durationListened?: number;
}

interface HistoryQuery {
  limit?: string;
}

export async function historyRoutes(
  fastify: FastifyInstance,
  options: { db?: typeof defaultDb } = {},
): Promise<void> {
  const database = options.db ?? defaultDb;

  fastify.post<{
    Body: RecordHistoryBody;
    Reply: { success: true } | ApiError;
  }>('/api/history', async (request, reply) => {
    const trackId = Number(request.body?.trackId);
    if (!Number.isInteger(trackId) || trackId <= 0) {
      return reply.code(400).send({ error: 'trackId không hợp lệ', code: 'INVALID_ID' });
    }

    const [existing] = await database
      .select({ id: tracks.id })
      .from(tracks)
      .where(eq(tracks.id, trackId))
      .limit(1);

    if (!existing) {
      return reply.code(404).send({ error: 'Không tìm thấy bài hát', code: 'NOT_FOUND' });
    }

    const durationListened = Math.max(0, Number(request.body?.durationListened ?? 0) || 0);
    const now = Date.now();

    await database.insert(playHistory).values({
      trackId,
      playedAt: now,
      durationListened,
    });

    await database
      .update(tracks)
      .set({
        playCount: sql`${tracks.playCount} + 1`,
        lastPlayedAt: now,
      })
      .where(eq(tracks.id, trackId));

    return reply.code(201).send({ success: true });
  });

  fastify.get<{
    Querystring: HistoryQuery;
    Reply: { history: PlayHistoryItem[] };
  }>('/api/history', async (request) => {
    const rawLimit = Number(request.query?.limit ?? 20);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, Math.trunc(rawLimit)), 100) : 20;

    const rows = await database
      .select({
        history: playHistory,
        track: tracks,
      })
      .from(playHistory)
      .innerJoin(tracks, eq(playHistory.trackId, tracks.id))
      .orderBy(desc(playHistory.playedAt))
      .limit(limit);

    return {
      history: rows.map((r) => ({
        id: r.history.id,
        trackId: r.history.trackId,
        playedAt: r.history.playedAt,
        durationListened: r.history.durationListened,
        track: mapTrackRow(r.track),
      })),
    };
  });
}
