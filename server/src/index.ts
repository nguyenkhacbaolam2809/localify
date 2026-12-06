import Fastify from 'fastify';
import cors from '@fastify/cors';
import { sql } from 'drizzle-orm';
import type { HealthResponse } from '@localify/shared';
import { db, ensureSchema, sqlite, DB_PATH } from './db/index.js';
import { folders, playlists, tracks } from './db/schema.js';
import { folderRoutes } from './routes/folders.js';
import { coverRoutes } from './routes/covers.js';
import { streamRoutes } from './routes/stream.js';
import { historyRoutes } from './routes/history.js';
import { trackRoutes } from './routes/tracks.js';
import { playlistRoutes } from './routes/playlists.js';
import { lyricsRoutes } from './routes/lyrics.js';
import { youtubeRoutes } from './routes/youtube.js';
import { shutdownAllYtJobs } from './services/youtube.js';

const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '127.0.0.1';

const fastify = Fastify({
  logger: true,
});

await fastify.register(cors, {
  origin: true,
});

ensureSchema();

await fastify.register(folderRoutes);
await fastify.register(coverRoutes);
await fastify.register(streamRoutes);
await fastify.register(historyRoutes);
await fastify.register(trackRoutes);
await fastify.register(playlistRoutes);
await fastify.register(lyricsRoutes);
await fastify.register(youtubeRoutes);

fastify.get<{ Reply: HealthResponse }>('/api/health', async () => {
  const [folderCount] = await db.select({ count: sql<number>`count(*)` }).from(folders);
  const [trackCount] = await db.select({ count: sql<number>`count(*)` }).from(tracks);
  const [playlistCount] = await db.select({ count: sql<number>`count(*)` }).from(playlists);

  return {
    status: 'ok',
    database: 'connected',
    tables: {
      folders: folderCount?.count ?? 0,
      tracks: trackCount?.count ?? 0,
      playlists: playlistCount?.count ?? 0,
    },
    timestamp: Date.now(),
  };
});

const shutdown = async () => {
  fastify.log.info('Shutting down Localify server...');
  shutdownAllYtJobs();
  await fastify.close();
  sqlite.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

try {
  const address = await fastify.listen({ port: PORT, host: HOST });
  fastify.log.info(`Localify server listening at ${address} (SQLite: ${DB_PATH})`);
} catch (err) {
  fastify.log.error(err);
  sqlite.close();
  process.exit(1);
}
