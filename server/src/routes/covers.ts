import fs from 'node:fs';
import type { FastifyInstance } from 'fastify';
import { resolveCachedCover } from '../services/coverCache.js';
import { attachStreamCleanup } from '../utils/validation.js';

export const DEFAULT_COVER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">
  <rect width="128" height="128" rx="8" fill="#282828" />
  <circle cx="64" cy="64" r="28" stroke="#535353" stroke-width="4" />
  <path d="M58 50v24.5a6.5 6.5 0 1 1-4-6V47l22-5v22.5a6.5 6.5 0 1 1-4-6V46.5L58 50Z" fill="#B3B3B3" />
</svg>`;

interface CoverParams {
  hash: string;
}

export async function coverRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Params: CoverParams }>('/api/covers/:hash', async (request, reply) => {
    try {
      const resolved = resolveCachedCover(request.params.hash);
      if (!resolved) {
        return reply
          .header('Content-Type', 'image/svg+xml')
          .header('Cache-Control', 'public, max-age=86400')
          .send(DEFAULT_COVER_SVG);
      }

      const stream = fs.createReadStream(resolved.filePath);
      attachStreamCleanup(stream, request, reply);
      return reply
        .header('Content-Type', resolved.mimeType)
        .header('Cache-Control', 'public, max-age=31536000, immutable')
        .send(stream);
    } catch (err) {
      request.log.error(err, 'Failed to serve cover image');
      return reply
        .header('Content-Type', 'image/svg+xml')
        .header('Cache-Control', 'no-store')
        .send(DEFAULT_COVER_SVG);
    }
  });
}
