import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

const rootEnvPath = path.join(repoRoot, '.env');
if (fs.existsSync(rootEnvPath)) {
  process.loadEnvFile(rootEnvPath);
}

const isProduction = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT ?? (isProduction ? 3000 : 3001));
const HOST = process.env.HOST ?? '127.0.0.1';

const fastify = Fastify({
  logger: true,
});

fastify.setErrorHandler((error, request, reply) => {
  const errObj = error as { statusCode?: number; code?: string; message?: string };
  const statusCode =
    typeof errObj.statusCode === 'number' && errObj.statusCode >= 400 ? errObj.statusCode : 500;
  if (statusCode >= 500) {
    request.log.error(error);
  }
  return reply.code(statusCode).send({
    error: statusCode >= 500 ? 'Lỗi máy chủ nội bộ' : errObj.message || 'Yêu cầu không hợp lệ',
    code: errObj.code || (statusCode >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST'),
  });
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

if (isProduction) {
  const clientDistDir = path.join(repoRoot, 'client', 'dist');
  if (fs.existsSync(clientDistDir)) {
    await fastify.register(fastifyStatic, {
      root: clientDistDir,
      wildcard: false,
    });

    fastify.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api')) {
        return reply.code(404).send({ error: 'API endpoint not found', code: 'NOT_FOUND' });
      }
      if (request.method === 'GET' || request.method === 'HEAD') {
        return reply.type('text/html; charset=utf-8').sendFile('index.html');
      }
      return reply.code(404).send({ error: 'Not Found' });
    });
  } else {
    fastify.log.warn(`client/dist not found at ${clientDistDir}. Run "npm run build" first.`);
  }
}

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
  fastify.log.info(
    `Localify server (${isProduction ? 'production' : 'development'}) listening at ${address} (SQLite: ${DB_PATH})`,
  );
} catch (err) {
  fastify.log.error(err);
  sqlite.close();
  process.exit(1);
}
