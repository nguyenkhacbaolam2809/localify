import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { desc, eq } from 'drizzle-orm';
import type { ApiError, Folder, ScanResult, ScanStatus } from '@localify/shared';
import { db } from '../db/index.js';
import { folders } from '../db/schema.js';
import { getScanStatus, scanFolder } from '../services/scanner.js';

interface CreateFolderBody {
  path?: string;
  name?: string;
}

interface FolderIdParams {
  id: string;
}

export async function folderRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.get<{ Reply: { folders: Folder[] } }>('/api/folders', async () => {
    const rows = await db.select().from(folders).orderBy(desc(folders.createdAt));
    return { folders: rows };
  });

  fastify.get<{ Reply: ScanStatus }>('/api/scan/status', async () => {
    return getScanStatus();
  });

  fastify.post<{
    Body: CreateFolderBody;
    Reply: { folder: Folder; scanResult: ScanResult } | ApiError;
  }>('/api/folders', async (request, reply) => {
    const rawPath = request.body?.path?.trim();
    if (!rawPath) {
      return reply.code(400).send({ error: 'Đường dẫn thư mục không được để trống', code: 'INVALID_PATH' });
    }

    const resolvedPath = path.resolve(rawPath);
    try {
      const stat = fs.statSync(resolvedPath);
      if (!stat.isDirectory()) {
        return reply.code(400).send({ error: 'Đường dẫn không phải là thư mục', code: 'NOT_A_DIRECTORY' });
      }
    } catch {
      return reply.code(400).send({ error: 'Không tìm thấy thư mục trên ổ cứng', code: 'DIR_NOT_FOUND' });
    }

    const existing = await db
      .select()
      .from(folders)
      .where(eq(folders.path, resolvedPath))
      .limit(1);

    if (existing.length > 0) {
      return reply.code(409).send({ error: 'Thư mục này đã được thêm trước đó', code: 'DUPLICATE_FOLDER' });
    }

    const displayName = request.body?.name?.trim() || path.basename(resolvedPath) || resolvedPath;
    const now = Date.now();

    const [inserted] = await db
      .insert(folders)
      .values({
        path: resolvedPath,
        name: displayName,
        trackCount: 0,
        lastScannedAt: null,
        createdAt: now,
      })
      .returning();

    const scanResult = await scanFolder(inserted.id, resolvedPath);
    const [updatedFolder] = await db
      .select()
      .from(folders)
      .where(eq(folders.id, inserted.id))
      .limit(1);

    return reply.code(201).send({
      folder: updatedFolder ?? inserted,
      scanResult,
    });
  });

  fastify.post<{
    Params: FolderIdParams;
    Reply: { folder: Folder; scanResult: ScanResult } | ApiError;
  }>('/api/folders/:id/scan', async (request, reply) => {
    const folderId = Number(request.params.id);
    if (!Number.isInteger(folderId) || folderId <= 0) {
      return reply.code(400).send({ error: 'ID thư mục không hợp lệ', code: 'INVALID_ID' });
    }

    const [folder] = await db.select().from(folders).where(eq(folders.id, folderId)).limit(1);
    if (!folder) {
      return reply.code(404).send({ error: 'Không tìm thấy thư mục', code: 'NOT_FOUND' });
    }

    if (!fs.existsSync(folder.path)) {
      return reply.code(400).send({ error: 'Thư mục gốc không còn tồn tại trên đĩa', code: 'DIR_NOT_FOUND' });
    }

    const scanResult = await scanFolder(folder.id, folder.path);
    const [updatedFolder] = await db.select().from(folders).where(eq(folders.id, folder.id)).limit(1);

    return {
      folder: updatedFolder ?? folder,
      scanResult,
    };
  });

  fastify.delete<{
    Params: FolderIdParams;
    Reply: { success: true } | ApiError;
  }>('/api/folders/:id', async (request, reply) => {
    const folderId = Number(request.params.id);
    if (!Number.isInteger(folderId) || folderId <= 0) {
      return reply.code(400).send({ error: 'ID thư mục không hợp lệ', code: 'INVALID_ID' });
    }

    const deleted = await db.delete(folders).where(eq(folders.id, folderId)).returning({ id: folders.id });
    if (deleted.length === 0) {
      return reply.code(404).send({ error: 'Không tìm thấy thư mục', code: 'NOT_FOUND' });
    }

    return { success: true };
  });
}
