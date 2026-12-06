import type { FastifyInstance } from 'fastify';
import { and, asc, desc, eq, like, or, sql, type SQL } from 'drizzle-orm';
import type { AlbumSummary, ArtistSummary, Track } from '@localify/shared';
import { db as defaultDb } from '../db/index.js';
import { tracks } from '../db/schema.js';
import { mapTrackRow } from './history.js';

interface TracksQuery {
  q?: string;
  artist?: string;
  album?: string;
  folderId?: string;
  hasLrc?: string;
  sort?: string;
  order?: string;
  limit?: string;
  offset?: string;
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
}
