import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, gt, or, sql, type SQL } from 'drizzle-orm';
import type {
  AlbumSummary,
  ApiError,
  ArtistSummary,
  SmartPlaylistResponse,
  Track,
} from '@localify/shared';
import { db as defaultDb } from '../db/index.js';
import { tracks } from '../db/schema.js';
import {
  escapeLikePattern,
  isPlainObject,
  isSmartPlaylistKind,
  parsePositiveInt,
} from '../utils/validation.js';
import { mapTrackRow } from './history.js';

interface TracksQuery {
  q?: string;
  artist?: string;
  album?: string;
  folderId?: string;
  hasLrc?: string;
  favorite?: string;
  sort?: string;
  order?: string;
  limit?: string;
  offset?: string;
}

interface TrackIdParams {
  id: string;
}

interface FavoriteBody {
  favorite?: unknown;
}

interface SmartPlaylistParams {
  kind: string;
}

export async function trackRoutes(
  fastify: FastifyInstance,
  options: { db?: typeof defaultDb } = {},
): Promise<void> {
  const database = options.db ?? defaultDb;

  fastify.get<{
    Querystring: TracksQuery;
    Reply: { tracks: Track[]; total: number } | ApiError;
  }>('/api/tracks', async (request, reply) => {
    const {
      q,
      artist,
      album,
      folderId,
      hasLrc,
      favorite,
      sort = 'title',
      order = 'asc',
      limit: rawLimitStr,
      offset: rawOffsetStr,
    } = request.query;

    const rawLimit = Number(rawLimitStr ?? 500);
    const rawOffset = Number(rawOffsetStr ?? 0);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(1, Math.trunc(rawLimit)), 5000) : 500;
    const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.trunc(rawOffset)) : 0;

    const conditions: SQL[] = [];

    const trimmedQ = typeof q === 'string' ? q.trim() : '';
    if (trimmedQ) {
      const pattern = `%${escapeLikePattern(trimmedQ)}%`;
      const searchCond = or(
        sql`${tracks.title} LIKE ${pattern} ESCAPE '\\'`,
        sql`${tracks.artist} LIKE ${pattern} ESCAPE '\\'`,
        sql`${tracks.album} LIKE ${pattern} ESCAPE '\\'`,
      );
      if (searchCond) conditions.push(searchCond);
    }

    if (typeof artist === 'string' && artist.trim()) {
      conditions.push(eq(tracks.artist, artist.trim()));
    }

    if (typeof album === 'string' && album.trim()) {
      conditions.push(eq(tracks.album, album.trim()));
    }

    if (folderId !== undefined && folderId !== '') {
      const parsedFolderId = parsePositiveInt(folderId);
      if (!parsedFolderId) {
        return reply.code(400).send({ error: 'folderId không hợp lệ', code: 'INVALID_ID' });
      }
      conditions.push(eq(tracks.folderId, parsedFolderId));
    }

    if (hasLrc === '1' || hasLrc === 'true') {
      conditions.push(eq(tracks.hasLrc, 1));
    }

    if (favorite === '1' || favorite === 'true') {
      conditions.push(eq(tracks.isFavorite, 1));
    }

    try {
      const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

      const dir = order === 'desc' ? desc : asc;
      const orderByCol =
        sort === 'artist'
          ? dir(tracks.artist)
          : sort === 'album'
            ? dir(tracks.album)
            : sort === 'plays'
              ? dir(tracks.playCount)
              : sort === 'recent'
                ? dir(tracks.createdAt)
                : dir(tracks.title);

      const [countRow] = await database
        .select({ count: sql<number>`count(*)` })
        .from(tracks)
        .where(whereClause);

      const rows = await database
        .select()
        .from(tracks)
        .where(whereClause)
        .orderBy(orderByCol, asc(tracks.trackNumber), asc(tracks.id))
        .limit(limit)
        .offset(offset);

      return {
        tracks: rows.map(mapTrackRow),
        total: countRow?.count ?? 0,
      };
    } catch (err) {
      request.log.error(err, 'Failed to query tracks');
      return reply.code(500).send({ error: 'Không tải được danh sách bài hát', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.get<{
    Params: TrackIdParams;
    Reply: { track: Track } | ApiError;
  }>('/api/tracks/:id', async (request, reply) => {
    const trackId = parsePositiveInt(request.params.id);
    if (!trackId) {
      return reply.code(400).send({ error: 'ID bài hát không hợp lệ', code: 'INVALID_ID' });
    }

    try {
      const [row] = await database
        .select()
        .from(tracks)
        .where(eq(tracks.id, trackId))
        .limit(1);

      if (!row) {
        return reply.code(404).send({ error: 'Không tìm thấy bài hát', code: 'NOT_FOUND' });
      }

      return { track: mapTrackRow(row) };
    } catch (err) {
      request.log.error(err, 'Failed to fetch track detail');
      return reply.code(500).send({ error: 'Không tải được chi tiết bài hát', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.get<{ Reply: { artists: ArtistSummary[] } | ApiError }>('/api/artists', async (request, reply) => {
    try {
      const rows = await database
        .select({
          artist: tracks.artist,
          trackCount: sql<number>`count(*)`,
          albumCount: sql<number>`count(distinct ${tracks.album})`,
          coverHash: sql<string | null>`max(${tracks.coverHash})`,
        })
        .from(tracks)
        .groupBy(tracks.artist)
        .orderBy(asc(tracks.artist));

      return { artists: rows };
    } catch (err) {
      request.log.error(err, 'Failed to fetch artists');
      return reply.code(500).send({ error: 'Không tải được danh sách nghệ sĩ', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.get<{ Reply: { albums: AlbumSummary[] } | ApiError }>('/api/albums', async (request, reply) => {
    try {
      const rows = await database
        .select({
          album: tracks.album,
          artist: sql<string>`min(${tracks.artist})`,
          year: sql<number | null>`max(${tracks.year})`,
          trackCount: sql<number>`count(*)`,
          coverHash: sql<string | null>`max(${tracks.coverHash})`,
        })
        .from(tracks)
        .groupBy(tracks.album)
        .orderBy(asc(tracks.album));

      return { albums: rows };
    } catch (err) {
      request.log.error(err, 'Failed to fetch albums');
      return reply.code(500).send({ error: 'Không tải được danh sách album', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.post<{
    Params: TrackIdParams;
    Body: FavoriteBody;
    Reply: { track: Track } | ApiError;
  }>('/api/tracks/:id/favorite', async (request, reply) => {
    const trackId = parsePositiveInt(request.params.id);
    if (!trackId) {
      return reply.code(400).send({ error: 'ID bài hát không hợp lệ', code: 'INVALID_ID' });
    }

    if (request.body !== undefined && request.body !== null) {
      if (!isPlainObject(request.body)) {
        return reply.code(400).send({ error: 'Payload không hợp lệ', code: 'INVALID_BODY' });
      }
      if (request.body.favorite !== undefined && typeof request.body.favorite !== 'boolean') {
        return reply.code(400).send({ error: 'Giá trị favorite phải là boolean', code: 'INVALID_BODY' });
      }
    }

    try {
      const [existing] = await database
        .select()
        .from(tracks)
        .where(eq(tracks.id, trackId))
        .limit(1);

      if (!existing) {
        return reply.code(404).send({ error: 'Không tìm thấy bài hát', code: 'NOT_FOUND' });
      }

      const nextFavorite =
        isPlainObject(request.body) && typeof request.body.favorite === 'boolean'
          ? request.body.favorite
          : existing.isFavorite === 0;
      const now = Date.now();

      const [updated] = await database
        .update(tracks)
        .set({
          isFavorite: nextFavorite ? 1 : 0,
          favoritedAt: nextFavorite ? now : null,
          updatedAt: now,
        })
        .where(eq(tracks.id, trackId))
        .returning();

      return { track: mapTrackRow(updated) };
    } catch (err) {
      request.log.error(err, 'Failed to toggle favorite');
      return reply.code(500).send({ error: 'Không thể cập nhật yêu thích', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.get<{
    Params: SmartPlaylistParams;
    Reply: SmartPlaylistResponse | ApiError;
  }>('/api/smart-playlists/:kind', async (request, reply) => {
    const rawKind = request.params.kind;
    if (!isSmartPlaylistKind(rawKind)) {
      return reply.code(404).send({ error: 'Smart playlist không tồn tại', code: 'NOT_FOUND' });
    }

    try {
      if (rawKind === 'favorites') {
        const rows = await database
          .select()
          .from(tracks)
          .where(eq(tracks.isFavorite, 1))
          .orderBy(desc(tracks.favoritedAt), asc(tracks.title));

        return {
          kind: rawKind,
          title: 'Bài hát yêu thích',
          description: 'Tất cả bài hát bạn đã nhấn thích',
          tracks: rows.map(mapTrackRow),
        };
      }

      if (rawKind === 'most-played') {
        const rows = await database
          .select()
          .from(tracks)
          .where(gt(tracks.playCount, 0))
          .orderBy(desc(tracks.playCount), desc(tracks.lastPlayedAt), asc(tracks.title))
          .limit(100);

        return {
          kind: rawKind,
          title: 'Nghe nhiều nhất',
          description: 'Top bài hát có lượt phát cao nhất trong thư viện',
          tracks: rows.map(mapTrackRow),
        };
      }

      const rows = await database
        .select()
        .from(tracks)
        .orderBy(desc(tracks.createdAt), asc(tracks.title))
        .limit(100);

      return {
        kind: rawKind,
        title: 'Mới thêm gần đây',
        description: 'Các bài hát mới được quét vào thư viện',
        tracks: rows.map(mapTrackRow),
      };
    } catch (err) {
      request.log.error(err, 'Failed to fetch smart playlist');
      return reply.code(500).send({ error: 'Không tải được Smart Playlist', code: 'INTERNAL_ERROR' });
    }
  });
}
