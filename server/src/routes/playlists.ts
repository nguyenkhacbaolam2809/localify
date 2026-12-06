import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type {
  ApiError,
  Playlist,
  PlaylistSummary,
  PlaylistTrackItem,
} from '@localify/shared';
import { db as defaultDb } from '../db/index.js';
import { playlists, playlistTracks, tracks } from '../db/schema.js';
import { mapTrackRow } from './history.js';

interface PlaylistParams {
  id: string;
}

interface PlaylistItemParams {
  id: string;
  itemId: string;
}

interface CreatePlaylistBody {
  name?: string;
  description?: string;
}

interface UpdatePlaylistBody {
  name?: string;
  description?: string;
}

interface AddTracksBody {
  trackIds?: number[];
}

interface ReorderBody {
  itemIds?: number[];
}

export async function playlistRoutes(
  fastify: FastifyInstance,
  options: { db?: typeof defaultDb } = {},
): Promise<void> {
  const database = options.db ?? defaultDb;

  fastify.get<{ Reply: { playlists: PlaylistSummary[] } }>('/api/playlists', async () => {
    const rows = await database
      .select({
        id: playlists.id,
        name: playlists.name,
        description: playlists.description,
        coverHash: playlists.coverHash,
        createdAt: playlists.createdAt,
        updatedAt: playlists.updatedAt,
        trackCount: sql<number>`count(${playlistTracks.id})`,
      })
      .from(playlists)
      .leftJoin(playlistTracks, eq(playlists.id, playlistTracks.playlistId))
      .groupBy(playlists.id)
      .orderBy(desc(playlists.updatedAt));

    return { playlists: rows };
  });

  fastify.post<{
    Body: CreatePlaylistBody;
    Reply: { playlist: Playlist } | ApiError;
  }>('/api/playlists', async (request, reply) => {
    const name = request.body?.name?.trim();
    if (!name) {
      return reply.code(400).send({ error: 'Tên playlist không được để trống', code: 'INVALID_NAME' });
    }

    const now = Date.now();
    const [created] = await database
      .insert(playlists)
      .values({
        name,
        description: request.body?.description?.trim() || null,
        coverHash: null,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return reply.code(201).send({ playlist: created });
  });

  fastify.get<{
    Params: PlaylistParams;
    Reply: { playlist: Playlist; tracks: PlaylistTrackItem[] } | ApiError;
  }>('/api/playlists/:id', async (request, reply) => {
    const playlistId = Number(request.params.id);
    if (!Number.isInteger(playlistId) || playlistId <= 0) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    const [playlist] = await database
      .select()
      .from(playlists)
      .where(eq(playlists.id, playlistId))
      .limit(1);

    if (!playlist) {
      return reply.code(404).send({ error: 'Không tìm thấy playlist', code: 'NOT_FOUND' });
    }

    const rows = await database
      .select({
        item: playlistTracks,
        track: tracks,
      })
      .from(playlistTracks)
      .innerJoin(tracks, eq(playlistTracks.trackId, tracks.id))
      .where(eq(playlistTracks.playlistId, playlistId))
      .orderBy(asc(playlistTracks.position), asc(playlistTracks.id));

    return {
      playlist,
      tracks: rows.map((r) => ({
        itemId: r.item.id,
        playlistId: r.item.playlistId,
        position: r.item.position,
        addedAt: r.item.addedAt,
        track: mapTrackRow(r.track),
      })),
    };
  });

  fastify.patch<{
    Params: PlaylistParams;
    Body: UpdatePlaylistBody;
    Reply: { playlist: Playlist } | ApiError;
  }>('/api/playlists/:id', async (request, reply) => {
    const playlistId = Number(request.params.id);
    if (!Number.isInteger(playlistId) || playlistId <= 0) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    const [existing] = await database
      .select()
      .from(playlists)
      .where(eq(playlists.id, playlistId))
      .limit(1);

    if (!existing) {
      return reply.code(404).send({ error: 'Không tìm thấy playlist', code: 'NOT_FOUND' });
    }

    const nextName =
      request.body?.name !== undefined ? request.body.name.trim() : existing.name;
    if (!nextName) {
      return reply.code(400).send({ error: 'Tên playlist không được để trống', code: 'INVALID_NAME' });
    }

    const nextDescription =
      request.body?.description !== undefined
        ? request.body.description.trim() || null
        : existing.description;

    const [updated] = await database
      .update(playlists)
      .set({
        name: nextName,
        description: nextDescription,
        updatedAt: Date.now(),
      })
      .where(eq(playlists.id, playlistId))
      .returning();

    return { playlist: updated };
  });

  fastify.delete<{
    Params: PlaylistParams;
    Reply: { success: true } | ApiError;
  }>('/api/playlists/:id', async (request, reply) => {
    const playlistId = Number(request.params.id);
    if (!Number.isInteger(playlistId) || playlistId <= 0) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    const deleted = await database
      .delete(playlists)
      .where(eq(playlists.id, playlistId))
      .returning({ id: playlists.id });

    if (deleted.length === 0) {
      return reply.code(404).send({ error: 'Không tìm thấy playlist', code: 'NOT_FOUND' });
    }

    return { success: true };
  });

  fastify.post<{
    Params: PlaylistParams;
    Body: AddTracksBody;
    Reply: { added: number } | ApiError;
  }>('/api/playlists/:id/tracks', async (request, reply) => {
    const playlistId = Number(request.params.id);
    if (!Number.isInteger(playlistId) || playlistId <= 0) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    const trackIds = (request.body?.trackIds ?? []).filter(
      (id) => Number.isInteger(id) && id > 0,
    );
    if (trackIds.length === 0) {
      return reply.code(400).send({ error: 'Danh sách trackIds không hợp lệ', code: 'INVALID_TRACKS' });
    }

    const [playlist] = await database
      .select()
      .from(playlists)
      .where(eq(playlists.id, playlistId))
      .limit(1);

    if (!playlist) {
      return reply.code(404).send({ error: 'Không tìm thấy playlist', code: 'NOT_FOUND' });
    }

    const validTracks = await database
      .select({ id: tracks.id, coverHash: tracks.coverHash })
      .from(tracks)
      .where(inArray(tracks.id, trackIds));

    if (validTracks.length === 0) {
      return reply.code(404).send({ error: 'Không tìm thấy bài hát hợp lệ', code: 'NOT_FOUND' });
    }

    const validById = new Map(validTracks.map((t) => [t.id, t]));
    const [maxPosRow] = await database
      .select({ maxPos: sql<number | null>`max(${playlistTracks.position})` })
      .from(playlistTracks)
      .where(eq(playlistTracks.playlistId, playlistId));

    let nextPosition = (maxPosRow?.maxPos ?? -1) + 1;
    const now = Date.now();
    const valuesToInsert: Array<typeof playlistTracks.$inferInsert> = [];
    let firstCoverHash: string | null = null;

    for (const tid of trackIds) {
      const found = validById.get(tid);
      if (!found) continue;
      if (!firstCoverHash && found.coverHash) firstCoverHash = found.coverHash;
      valuesToInsert.push({
        playlistId,
        trackId: tid,
        position: nextPosition++,
        addedAt: now,
      });
    }

    if (valuesToInsert.length > 0) {
      await database.insert(playlistTracks).values(valuesToInsert);
      await database
        .update(playlists)
        .set({
          coverHash: playlist.coverHash ?? firstCoverHash,
          updatedAt: now,
        })
        .where(eq(playlists.id, playlistId));
    }

    return reply.code(201).send({ added: valuesToInsert.length });
  });

  fastify.delete<{
    Params: PlaylistItemParams;
    Reply: { success: true } | ApiError;
  }>('/api/playlists/:id/tracks/:itemId', async (request, reply) => {
    const playlistId = Number(request.params.id);
    const itemId = Number(request.params.itemId);
    if (
      !Number.isInteger(playlistId) ||
      playlistId <= 0 ||
      !Number.isInteger(itemId) ||
      itemId <= 0
    ) {
      return reply.code(400).send({ error: 'ID không hợp lệ', code: 'INVALID_ID' });
    }

    const deleted = await database
      .delete(playlistTracks)
      .where(
        and(eq(playlistTracks.id, itemId), eq(playlistTracks.playlistId, playlistId)),
      )
      .returning({ id: playlistTracks.id });

    if (deleted.length === 0) {
      return reply.code(404).send({ error: 'Không tìm thấy bài hát trong playlist', code: 'NOT_FOUND' });
    }

    await database
      .update(playlists)
      .set({ updatedAt: Date.now() })
      .where(eq(playlists.id, playlistId));

    return { success: true };
  });

  fastify.patch<{
    Params: PlaylistParams;
    Body: ReorderBody;
    Reply: { success: true } | ApiError;
  }>('/api/playlists/:id/reorder', async (request, reply) => {
    const playlistId = Number(request.params.id);
    if (!Number.isInteger(playlistId) || playlistId <= 0) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    const itemIds = (request.body?.itemIds ?? []).filter(
      (id) => Number.isInteger(id) && id > 0,
    );
    if (itemIds.length === 0) {
      return reply.code(400).send({ error: 'Danh sách itemIds không hợp lệ', code: 'INVALID_ITEMS' });
    }

    database.transaction((tx) => {
      for (let i = 0; i < itemIds.length; i++) {
        tx.update(playlistTracks)
          .set({ position: i })
          .where(
            and(
              eq(playlistTracks.id, itemIds[i]),
              eq(playlistTracks.playlistId, playlistId),
            ),
          )
          .run();
      }
      tx.update(playlists)
        .set({ updatedAt: Date.now() })
        .where(eq(playlists.id, playlistId))
        .run();
    });

    return { success: true };
  });
}
