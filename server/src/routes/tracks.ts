import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, gt, like, or, sql, type SQL } from 'drizzle-orm';
import type {
  AlbumSummary,
  ApiError,
  ArtistSummary,
  SmartPlaylistKind,
  SmartPlaylistResponse,
  Track,
} from '@localify/shared';
import { db as defaultDb } from '../db/index.js';
import { tracks } from '../db/schema.js';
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
  favorite?: boolean;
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
    Reply: { tracks: Track[]; total: number };
  }>('/api/tracks', async (request) => {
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

    const trimmedQ = q?.trim();
    if (trimmedQ) {
      const pattern = `%${trimmedQ}%`;
      const searchCond = or(
        like(tracks.title, pattern),
        like(tracks.artist, pattern),
        like(tracks.album, pattern),
      );
      if (searchCond) conditions.push(searchCond);
    }

    if (artist?.trim()) {
      conditions.push(eq(tracks.artist, artist.trim()));
    }

    if (album?.trim()) {
      conditions.push(eq(tracks.album, album.trim()));
    }

    if (folderId !== undefined && folderId !== '') {
      const parsedFolderId = Number(folderId);
      if (Number.isInteger(parsedFolderId) && parsedFolderId > 0) {
        conditions.push(eq(tracks.folderId, parsedFolderId));
      }
    }

    if (hasLrc === '1' || hasLrc === 'true') {
      conditions.push(eq(tracks.hasLrc, 1));
    }

    if (favorite === '1' || favorite === 'true') {
      conditions.push(eq(tracks.isFavorite, 1));
    }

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
  });

  fastify.get<{ Reply: { artists: ArtistSummary[] } }>('/api/artists', async () => {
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
  });

  fastify.get<{ Reply: { albums: AlbumSummary[] } }>('/api/albums', async () => {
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
  });

  fastify.post<{
    Params: TrackIdParams;
    Body: FavoriteBody;
    Reply: { track: Track } | ApiError;
  }>('/api/tracks/:id/favorite', async (request, reply) => {
    const trackId = Number(request.params.id);
    if (!Number.isInteger(trackId) || trackId <= 0) {
      return reply.code(400).send({ error: 'ID bài hát không hợp lệ', code: 'INVALID_ID' });
    }

    const [existing] = await database
      .select()
      .from(tracks)
      .where(eq(tracks.id, trackId))
      .limit(1);

    if (!existing) {
      return reply.code(404).send({ error: 'Không tìm thấy bài hát', code: 'NOT_FOUND' });
    }

    const nextFavorite =
      typeof request.body?.favorite === 'boolean'
        ? request.body.favorite
        : !Boolean(existing.isFavorite);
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
  });

  fastify.get<{
    Params: SmartPlaylistParams;
    Reply: SmartPlaylistResponse | ApiError;
  }>('/api/smart-playlists/:kind', async (request, reply) => {
    const kind = request.params.kind as SmartPlaylistKind;

    if (kind === 'favorites') {
      const rows = await database
        .select()
        .from(tracks)
        .where(eq(tracks.isFavorite, 1))
        .orderBy(desc(tracks.favoritedAt), asc(tracks.title));

      return {
        kind,
        title: 'Bài hát yêu thích',
        description: 'Tất cả bài hát bạn đã nhấn thích',
        tracks: rows.map(mapTrackRow),
      };
    }

    if (kind === 'most-played') {
      const rows = await database
        .select()
        .from(tracks)
        .where(gt(tracks.playCount, 0))
        .orderBy(desc(tracks.playCount), desc(tracks.lastPlayedAt), asc(tracks.title))
        .limit(100);

      return {
        kind,
        title: 'Nghe nhiều nhất',
        description: 'Top bài hát có lượt phát cao nhất trong thư viện',
        tracks: rows.map(mapTrackRow),
      };
    }

    if (kind === 'recently-added') {
      const rows = await database
        .select()
        .from(tracks)
        .orderBy(desc(tracks.createdAt), asc(tracks.title))
        .limit(100);

      return {
        kind,
        title: 'Mới thêm gần đây',
        description: 'Các bài hát mới được quét vào thư viện',
        tracks: rows.map(mapTrackRow),
      };
    }

    return reply.code(404).send({ error: 'Smart playlist không tồn tại', code: 'NOT_FOUND' });
  });
}
