import { HttpStatus, Injectable } from '@nestjs/common';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { FileSensitivity } from '@endeshapay/database';
import { hasPermission, type FileUrl, type UploadedFile } from '@endeshapay/shared';
import { env } from '../config/env';
import { AppException, forbidden, notFound } from '../common/errors';
import type { RiderContext, TenantContext } from '../common/context';
import { ClockService, PrismaService } from '../common/prisma.service';
import { AuditService } from './audit.service';

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Storage abstraction: local disk in development; an S3/GCS driver implements the same interface in production. */
export interface StorageDriver {
  put(key: string, data: Buffer, mimeType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

export class LocalDiskDriver implements StorageDriver {
  private readonly root = resolve(env().STORAGE_LOCAL_DIR);

  private path(key: string): string {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root)) throw new Error('Invalid storage key');
    return p;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data);
  }

  get(key: string): Promise<Buffer> {
    return readFile(this.path(key));
  }

  async delete(key: string): Promise<void> {
    await unlink(this.path(key)).catch(() => undefined);
  }
}

/** Detect type from magic bytes; never trust the client's Content-Type. */
export function sniffMime(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mime: 'image/png', ext: 'png' };
  }
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' };
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') return { mime: 'application/pdf', ext: 'pdf' };
  return null;
}

export interface IncomingFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

@Injectable()
export class FilesService {
  private readonly driver: StorageDriver = new LocalDiskDriver();

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
  ) {}

  async upload(
    file: IncomingFile | undefined,
    owner: { organizationId: string | null; uploadedById: string },
    sensitivity: FileSensitivity = 'STANDARD',
  ): Promise<UploadedFile> {
    if (!file?.buffer?.length) {
      throw new AppException('VALIDATION_FAILED', 'Choose a file to upload', HttpStatus.BAD_REQUEST, { fields: { file: 'Choose a file to upload' } });
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new AppException('VALIDATION_FAILED', 'Files must be 10 MB or smaller', HttpStatus.BAD_REQUEST, { fields: { file: 'Files must be 10 MB or smaller' } });
    }
    const type = sniffMime(file.buffer);
    if (!type) {
      throw new AppException('VALIDATION_FAILED', 'Only JPG, PNG, WebP images and PDF documents are allowed', HttpStatus.BAD_REQUEST, {
        fields: { file: 'Only JPG, PNG, WebP images and PDF documents are allowed' },
      });
    }
    const key = `${owner.organizationId ?? 'platform'}/${randomUUID()}.${type.ext}`;
    await this.driver.put(key, file.buffer, type.mime);
    const safeName = file.originalname.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || `upload.${type.ext}`;
    const row = await this.prisma.storedFile.create({
      data: {
        organizationId: owner.organizationId,
        storageKey: key,
        originalName: safeName,
        mimeType: type.mime,
        sizeBytes: file.size,
        sha256: createHash('sha256').update(file.buffer).digest('hex'),
        sensitivity,
        uploadedById: owner.uploadedById,
        createdAt: this.clock.now(),
      },
    });
    return { id: row.id, originalName: row.originalName, mimeType: row.mimeType, sizeBytes: row.sizeBytes };
  }

  /** Signed URL for an owner/manager. MEDICAL files need medical.read and are audited. */
  async urlForTenant(ctx: TenantContext, fileId: string): Promise<FileUrl> {
    const file = await this.prisma.storedFile.findFirst({ where: { id: fileId, organizationId: ctx.organizationId, deletedAt: null } });
    if (!file) throw notFound('File');
    if (file.sensitivity === 'MEDICAL') {
      if (!hasPermission(ctx.role, 'medical.read')) throw forbidden('Medical documents are restricted to owners');
      await this.audit.record(this.prisma, ctx, { action: 'file.medical_access', entityType: 'StoredFile', entityId: file.id });
    }
    return this.sign(file.id);
  }

  /**
   * Signed URL for a rider. Only files that belong to this rider: their rider documents, their
   * profile photo, or attachments on their own leave / sick-off requests. Anything else is a 404,
   * never a 403, so ids cannot be probed. MEDICAL access is audited like the owner path.
   */
  async urlForRider(ctx: RiderContext, fileId: string): Promise<FileUrl> {
    const file = await this.prisma.storedFile.findFirst({ where: { id: fileId, organizationId: ctx.organizationId, deletedAt: null } });
    if (!file) throw notFound('File');
    const [document, photo, attachment] = await Promise.all([
      this.prisma.riderDocument.findFirst({ where: { fileId, riderId: ctx.riderId, deletedAt: null }, select: { id: true } }),
      this.prisma.rider.findFirst({ where: { id: ctx.riderId, photoFileId: fileId }, select: { id: true } }),
      this.prisma.requestAttachment.findFirst({
        where: {
          fileId,
          organizationId: ctx.organizationId,
          OR: [
            { leaveRequest: { riderId: ctx.riderId } },
            { sickOffRequest: { riderId: ctx.riderId } },
            { incident: { riderId: ctx.riderId } },
            { maintenanceRecord: { reportedByRiderId: ctx.riderId } },
          ],
        },
        select: { id: true },
      }),
    ]);
    if (!document && !photo && !attachment) throw notFound('File');
    if (file.sensitivity === 'MEDICAL') {
      await this.audit.record(this.prisma, ctx, { action: 'file.medical_access', entityType: 'StoredFile', entityId: file.id });
    }
    return this.sign(file.id);
  }

  /** Assert a set of file ids belongs to the tenant (optionally uploaded by a user). */
  async assertOwned(organizationId: string, fileIds: string[], uploadedById?: string): Promise<void> {
    if (!fileIds.length) return;
    const count = await this.prisma.storedFile.count({
      where: { id: { in: fileIds }, organizationId, deletedAt: null, ...(uploadedById ? { uploadedById } : {}) },
    });
    if (count !== new Set(fileIds).size) throw notFound('Attachment');
  }

  sign(fileId: string, ttlSeconds = 300): FileUrl {
    const expiresAt = new Date(this.clock.now().getTime() + ttlSeconds * 1000);
    const payload = Buffer.from(JSON.stringify({ f: fileId, e: expiresAt.getTime() })).toString('base64url');
    const sig = createHmac('sha256', env().FILE_URL_SIGNING_SECRET).update(payload).digest('base64url');
    return { url: `/api/v1/files/signed/${payload}.${sig}`, expiresAt: expiresAt.toISOString() };
  }

  /** Resolve a signed token to file bytes. Invalid or expired tokens look like missing files. */
  async resolveSigned(token: string): Promise<{ data: Buffer; mimeType: string; name: string }> {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) throw notFound('File');
    const expected = createHmac('sha256', env().FILE_URL_SIGNING_SECRET).update(payload).digest();
    const given = Buffer.from(sig, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw notFound('File');
    let parsed: { f: string; e: number };
    try {
      parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      throw notFound('File');
    }
    if (parsed.e < this.clock.now().getTime()) throw notFound('File');
    const file = await this.prisma.storedFile.findFirst({ where: { id: parsed.f, deletedAt: null } });
    if (!file) throw notFound('File');
    return { data: await this.driver.get(file.storageKey), mimeType: file.mimeType, name: file.originalName };
  }

  photoUrl(fileId: string | null | undefined): string | null {
    return fileId ? this.sign(fileId, 3600).url : null;
  }
}
