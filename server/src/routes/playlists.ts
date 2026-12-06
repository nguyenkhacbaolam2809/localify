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
import {
  isNonEmptyString,
  isPlainObject,
  parsePositiveInt,
  parsePositiveIntArray,
} from '../utils/validation.js';
import { mapTrackRow } from './history.js';

interface PlaylistParams {
  id: string;
}

interface PlaylistItemParams {
  id: string;
  itemId: string;
}

interface CreatePlaylistBody {
  name?: unknown;
  description?: unknown;
}

interface UpdatePlaylistBody {
  name?: unknown;
  description?: unknown;
}

interface AddTracksBody {
  trackIds?: unknown;
}

interface ReorderBody {
  itemIds?: unknown;
}

export async function playlistRoutes(
  fastify: FastifyInstance,
  options: { db?: typeof defaultDb } = {},
): Promise<void> {
  const database = options.db ?? defaultDb;

  fastify.get<{ Reply: { playlists: PlaylistSummary[] } | ApiError }>(
    '/api/playlists',
    async (request, reply) => {
      try {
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
      } catch (err) {
        request.log.error(err, 'Failed to list playlists');
        return reply.code(500).send({ error: 'Không tải được danh sách playlist', code: 'INTERNAL_ERROR' });
      }
    },
  );

  fastify.post<{
    Body: CreatePlaylistBody;
    Reply: { playlist: Playlist } | ApiError;
  }>('/api/playlists', async (request, reply) => {
    if (!isPlainObject(request.body) || !isNonEmptyString(request.body.name)) {
      return reply.code(400).send({ error: 'Tên playlist không được để trống', code: 'INVALID_NAME' });
    }

    const rawDesc = request.body.description;
    if (rawDesc !== undefined && rawDesc !== null && typeof rawDesc !== 'string') {
      return reply.code(400).send({ error: 'Mô tả playlist không hợp lệ', code: 'INVALID_DESCRIPTION' });
    }

    try {
      const now = Date.now();
      const [created] = await database
        .insert(playlists)
        .values({
          name: request.body.name.trim(),
          description: typeof rawDesc === 'string' ? rawDesc.trim() || null : null,
          coverHash: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      return reply.code(201).send({ playlist: created });
    } catch (err) {
      request.log.error(err, 'Failed to create playlist');
      return reply.code(500).send({ error: 'Không thể tạo playlist', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.get<{
    Params: PlaylistParams;
    Reply: { playlist: Playlist; tracks: PlaylistTrackItem[] } | ApiError;
  }>('/api/playlists/:id', async (request, reply) => {
    const playlistId = parsePositiveInt(request.params.id);
    if (!playlistId) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    try {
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
    } catch (err) {
      request.log.error(err, 'Failed to get playlist detail');
      return reply.code(500).send({ error: 'Không tải được playlist', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.patch<{
    Params: PlaylistParams;
    Body: UpdatePlaylistBody;
    Reply: { playlist: Playlist } | ApiError;
  }>('/api/playlists/:id', async (request, reply) => {
    const playlistId = parsePositiveInt(request.params.id);
    if (!playlistId) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    if (!isPlainObject(request.body)) {
      return reply.code(400).send({ error: 'Dữ liệu cập nhật không hợp lệ', code: 'INVALID_BODY' });
    }

    const { name, description } = request.body;
    if (name !== undefined && !isNonEmptyString(name)) {
      return reply.code(400).send({ error: 'Tên playlist không hợp lệ', code: 'INVALID_NAME' });
    }
    if (description !== undefined && description !== null && typeof description !== 'string') {
      return reply.code(400).send({ error: 'Mô tả playlist không hợp lệ', code: 'INVALID_DESCRIPTION' });
    }

    try {
      const [existing] = await database
        .select()
        .from(playlists)
        .where(eq(playlists.id, playlistId))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ error: 'Không tìm thấy playlist', code: 'NOT_FOUND' });
      }

      const nextName = isNonEmptyString(name) ? name.trim() : existing.name;
      const nextDescription =
        description !== undefined
          ? typeof description === 'string'
            ? description.trim() || null
            : null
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
    } catch (err) {
      request.log.error(err, 'Failed to update playlist');
      return reply.code(500).send({ error: 'Không thể cập nhật playlist', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.delete<{
    Params: PlaylistParams;
    Reply: { success: true } | ApiError;
  }>('/api/playlists/:id', async (request, reply) => {
    const playlistId = parsePositiveInt(request.params.id);
    if (!playlistId) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    try {
      const deleted = await database
        .delete(playlists)
        .where(eq(playlists.id, playlistId))
        .returning({ id: playlists.id });

      if (deleted.length === 0) {
        return reply.code(404).send({ error: 'Không tìm thấy playlist', code: 'NOT_FOUND' });
      }

      return { success: true };
    } catch (err) {
      request.log.error(err, 'Failed to delete playlist');
      return reply.code(500).send({ error: 'Không thể xóa playlist', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.post<{
    Params: PlaylistParams;
    Body: AddTracksBody;
    Reply: { added: number } | ApiError;
  }>('/api/playlists/:id/tracks', async (request, reply) => {
    const playlistId = parsePositiveInt(request.params.id);
    if (!playlistId) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    if (!isPlainObject(request.body)) {
      return reply.code(400).send({ error: 'Danh sách trackIds không hợp lệ', code: 'INVALID_TRACKS' });
    }

    const trackIds = parsePositiveIntArray(request.body.trackIds);
    if (!trackIds || trackIds.length === 0) {
      return reply.code(400).send({ error: 'Danh sách trackIds không hợp lệ', code: 'INVALID_TRACKS' });
    }

    try {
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
    } catch (err) {
      request.log.error(err, 'Failed to add tracks to playlist');
      return reply.code(500).send({ error: 'Không thể thêm bài hát vào playlist', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.delete<{
    Params: PlaylistItemParams;
    Reply: { success: true } | ApiError;
  }>('/api/playlists/:id/tracks/:itemId', async (request, reply) => {
    const playlistId = parsePositiveInt(request.params.id);
    const itemId = parsePositiveInt(request.params.itemId);
    if (!playlistId || !itemId) {
      return reply.code(400).send({ error: 'ID không hợp lệ', code: 'INVALID_ID' });
    }

    try {
      const deleted = await database
        .delete(playlistTracks)
        .where(and(eq(playlistTracks.id, itemId), eq(playlistTracks.playlistId, playlistId)))
        .returning({ id: playlistTracks.id });

      if (deleted.length === 0) {
        return reply.code(404).send({ error: 'Không tìm thấy bài hát trong playlist', code: 'NOT_FOUND' });
      }

      await database
        .update(playlists)
        .set({ updatedAt: Date.now() })
        .where(eq(playlists.id, playlistId));

      return { success: true };
    } catch (err) {
      request.log.error(err, 'Failed to remove track from playlist');
      return reply.code(500).send({ error: 'Không thể xóa bài hát khỏi playlist', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.patch<{
    Params: PlaylistParams;
    Body: ReorderBody;
    Reply: { success: true } | ApiError;
  }>('/api/playlists/:id/reorder', async (request, reply) => {
    const playlistId = parsePositiveInt(request.params.id);
    if (!playlistId) {
      return reply.code(400).send({ error: 'ID playlist không hợp lệ', code: 'INVALID_ID' });
    }

    if (!isPlainObject(request.body)) {
      return reply.code(400).send({ error: 'Danh sách itemIds không hợp lệ', code: 'INVALID_ITEMS' });
    }

    const itemIds = parsePositiveIntArray(request.body.itemIds);
    if (!itemIds || itemIds.length === 0) {
      return reply.code(400).send({ error: 'Danh sách itemIds không hợp lệ', code: 'INVALID_ITEMS' });
    }

    if (new Set(itemIds).size !== itemIds.length) {
      return reply.code(400).send({ error: 'Danh sách itemIds bị trùng lặp', code: 'DUPLICATE_ITEMS' });
    }

    try {
      const [playlist] = await database
        .select({ id: playlists.id })
        .from(playlists)
        .where(eq(playlists.id, playlistId))
        .limit(1);

      if (!playlist) {
        return reply.code(404).send({ error: 'Không tìm thấy playlist', code: 'NOT_FOUND' });
      }

      const existingItems = await database
        .select({ id: playlistTracks.id })
        .from(playlistTracks)
        .where(eq(playlistTracks.playlistId, playlistId));

      const existingSet = new Set(existingItems.map((item) => item.id));
      if (itemIds.some((id) => !existingSet.has(id))) {
        return reply.code(400).send({
          error: 'Danh sách itemIds chứa mục không thuộc playlist này',
          code: 'INVALID_ITEMS',
        });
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
    } catch (err) {
      request.log.error(err, 'Failed to reorder playlist');
      return reply.code(500).send({ error: 'Không thể sắp xếp lại playlist', code: 'INTERNAL_ERROR' });
    }
  });
}
