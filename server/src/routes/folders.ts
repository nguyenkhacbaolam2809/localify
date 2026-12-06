import fsp from 'node:fs/promises';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import type { ApiError, Folder, ScanResult, ScanStatus } from '@localify/shared';
import { db as defaultDb } from '../db/index.js';
import { folders } from '../db/schema.js';
import { getScanStatus, scanFolder } from '../services/scanner.js';
import { isPlainObject, parsePositiveInt } from '../utils/validation.js';

interface CreateFolderBody {
  path?: unknown;
  name?: unknown;
}

interface FolderIdParams {
  id: string;
}

export async function folderRoutes(
  fastify: FastifyInstance,
  options: { db?: typeof defaultDb } = {},
): Promise<void> {
  const database = options.db ?? defaultDb;

  fastify.get<{ Reply: { folders: Folder[] } | ApiError }>('/api/folders', async (request, reply) => {
    try {
      const rows = await database.select().from(folders).orderBy(desc(folders.createdAt));
      return { folders: rows };
    } catch (err) {
      request.log.error(err, 'Failed to list folders');
      return reply.code(500).send({ error: 'Không tải được danh sách thư mục', code: 'INTERNAL_ERROR' });
    }
  });

  fastify.get<{ Reply: ScanStatus }>('/api/scan/status', async () => {
    return getScanStatus();
  });

  fastify.post<{
    Body: CreateFolderBody;
    Reply: { folder: Folder; scanResult: ScanResult } | ApiError;
  }>('/api/folders', async (request, reply) => {
    if (!isPlainObject(request.body) || typeof request.body.path !== 'string') {
      return reply.code(400).send({ error: 'Đường dẫn thư mục không hợp lệ', code: 'INVALID_PATH' });
    }

    const rawPath = request.body.path.trim();
    if (!rawPath) {
      return reply.code(400).send({ error: 'Đường dẫn thư mục không được để trống', code: 'INVALID_PATH' });
    }

    if (request.body.name !== undefined && typeof request.body.name !== 'string') {
      return reply.code(400).send({ error: 'Tên thư mục không hợp lệ', code: 'INVALID_NAME' });
    }

    const resolvedPath = path.resolve(rawPath);
    try {
      const stat = await fsp.stat(resolvedPath);
      if (!stat.isDirectory()) {
        return reply.code(400).send({ error: 'Đường dẫn không phải là thư mục', code: 'NOT_A_DIRECTORY' });
      }
    } catch {
      return reply.code(400).send({ error: 'Không tìm thấy thư mục trên ổ cứng', code: 'DIR_NOT_FOUND' });
    }

    try {
      const existing = await database
        .select()
        .from(folders)
        .where(eq(folders.path, resolvedPath))
        .limit(1);

      if (existing.length > 0) {
        return reply.code(409).send({ error: 'Thư mục này đã được thêm trước đó', code: 'DUPLICATE_FOLDER' });
      }

      const displayName =
        (typeof request.body.name === 'string' ? request.body.name.trim() : '') ||
        path.basename(resolvedPath) ||
        resolvedPath;
      const now = Date.now();

      const [inserted] = await database
        .insert(folders)
        .values({
          path: resolvedPath,
          name: displayName,
          trackCount: 0,
          lastScannedAt: null,
          createdAt: now,
        })
        .returning();

      const scanResult = await scanFolder(inserted.id, resolvedPath, { db: database });
      const [updatedFolder] = await database
        .select()
        .from(folders)
        .where(eq(folders.id, inserted.id))
        .limit(1);

      return reply.code(201).send({
        folder: updatedFolder ?? inserted,
        scanResult,
      });
    } catch (err) {
      request.log.error(err, 'Failed to add and scan folder');
      return reply.code(500).send({ error: 'Không thể thêm hoặc quét thư mục', code: 'FOLDER_CREATE_FAILED' });
    }
  });

  fastify.post<{
    Params: FolderIdParams;
    Reply: { folder: Folder; scanResult: ScanResult } | ApiError;
  }>('/api/folders/:id/scan', async (request, reply) => {
    const folderId = parsePositiveInt(request.params.id);
    if (!folderId) {
      return reply.code(400).send({ error: 'ID thư mục không hợp lệ', code: 'INVALID_ID' });
    }

    try {
      const [folder] = await database.select().from(folders).where(eq(folders.id, folderId)).limit(1);
      if (!folder) {
        return reply.code(404).send({ error: 'Không tìm thấy thư mục', code: 'NOT_FOUND' });
      }

      try {
        const stat = await fsp.stat(folder.path);
        if (!stat.isDirectory()) {
          return reply.code(400).send({ error: 'Thư mục gốc không hợp lệ trên đĩa', code: 'DIR_NOT_FOUND' });
        }
      } catch {
        return reply.code(400).send({ error: 'Thư mục gốc không còn tồn tại trên đĩa', code: 'DIR_NOT_FOUND' });
      }

      const scanResult = await scanFolder(folder.id, folder.path, { db: database });
      const [updatedFolder] = await database.select().from(folders).where(eq(folders.id, folder.id)).limit(1);

      return {
        folder: updatedFolder ?? folder,
        scanResult,
      };
    } catch (err) {
      request.log.error(err, 'Failed to rescan folder');
      return reply.code(500).send({ error: 'Lỗi khi quét lại thư mục', code: 'FOLDER_SCAN_FAILED' });
    }
  });

  fastify.delete<{
    Params: FolderIdParams;
    Reply: { success: true } | ApiError;
  }>('/api/folders/:id', async (request, reply) => {
    const folderId = parsePositiveInt(request.params.id);
    if (!folderId) {
      return reply.code(400).send({ error: 'ID thư mục không hợp lệ', code: 'INVALID_ID' });
    }

    try {
      const deleted = await database.delete(folders).where(eq(folders.id, folderId)).returning({ id: folders.id });
      if (deleted.length === 0) {
        return reply.code(404).send({ error: 'Không tìm thấy thư mục', code: 'NOT_FOUND' });
      }

      return { success: true };
    } catch (err) {
      request.log.error(err, 'Failed to delete folder');
      return reply.code(500).send({ error: 'Không thể gỡ thư mục', code: 'FOLDER_DELETE_FAILED' });
    }
  });
}
