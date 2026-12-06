import type fs from 'node:fs';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { SmartPlaylistKind } from '@localify/shared';

const SMART_PLAYLIST_KINDS = new Set<SmartPlaylistKind>([
  'favorites',
  'most-played',
  'recently-added',
]);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function parsePositiveInt(value: unknown): number | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function parsePositiveIntArray(value: unknown): number[] | null {
  if (!Array.isArray(value)) return null;
  const parsed: number[] = [];
  for (const item of value) {
    if (typeof item !== 'number' || !Number.isInteger(item) || item <= 0) {
      return null;
    }
    parsed.push(item);
  }
  return parsed;
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function isSmartPlaylistKind(value: string): value is SmartPlaylistKind {
  return (SMART_PLAYLIST_KINDS as Set<string>).has(value);
}

/**
 * Ensures a file ReadStream is destroyed when the client disconnects early
 * and handles stream I/O errors cleanly without crashing or leaking descriptors.
 */
export function attachStreamCleanup(
  stream: fs.ReadStream,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  const destroyStream = () => {
    if (!stream.destroyed) {
      stream.destroy();
    }
  };

  const onResponseClose = () => {
    if (!reply.raw.writableFinished) {
      destroyStream();
    }
  };

  const onStreamError = (err: NodeJS.ErrnoException) => {
    cleanupListeners();
    destroyStream();
    if (!reply.raw.headersSent) {
      const status = err.code === 'ENOENT' ? 404 : 500;
      const code = err.code === 'ENOENT' ? 'FILE_MISSING' : 'STREAM_ERROR';
      void reply.code(status).send({ error: 'Không thể đọc file media', code });
    } else if (!reply.raw.destroyed) {
      reply.raw.destroy(err);
    }
  };

  const cleanupListeners = () => {
    request.raw.off('aborted', destroyStream);
    reply.raw.off('close', onResponseClose);
    stream.off('error', onStreamError);
    stream.off('close', cleanupListeners);
  };

  request.raw.once('aborted', destroyStream);
  reply.raw.once('close', onResponseClose);
  stream.once('error', onStreamError);
  stream.once('close', cleanupListeners);
}
