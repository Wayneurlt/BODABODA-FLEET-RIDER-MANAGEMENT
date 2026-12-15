import { Injectable } from '@nestjs/common';
import { PrismaService, type Db } from '../common/prisma.service';

/** Batched lookups used by mappers (user names, file metadata, duplicate references). */
@Injectable()
export class LookupService {
  constructor(private readonly prisma: PrismaService) {}

  async userNames(ids: Array<string | null | undefined>, db: Db = this.prisma): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((x): x is string => !!x && x !== 'SYSTEM'))];
    if (!unique.length) return new Map();
    const users = await db.user.findMany({ where: { id: { in: unique } }, select: { id: true, fullName: true } });
    return new Map(users.map((u) => [u.id, u.fullName]));
  }

  async files(ids: Array<string | null | undefined>, db: Db = this.prisma) {
    const unique = [...new Set(ids.filter((x): x is string => !!x))];
    if (!unique.length) return new Map<string, { originalName: string; mimeType: string; sizeBytes: number }>();
    const rows = await db.storedFile.findMany({
      where: { id: { in: unique } },
      select: { id: true, originalName: true, mimeType: true, sizeBytes: true },
    });
    return new Map(rows.map((f) => [f.id, f]));
  }

  /** Ids (from `payments`) whose reference is also used by another live payment in the organisation. */
  async duplicateReferences(
    organizationId: string,
    payments: Array<{ id: string; transactionReference: string | null }>,
    db: Db = this.prisma,
  ): Promise<Set<string>> {
    const refs = [...new Set(payments.map((p) => p.transactionReference).filter((r): r is string => !!r))];
    if (!refs.length) return new Set();
    const rows = await db.payment.findMany({
      where: { organizationId, transactionReference: { in: refs }, status: { in: ['PENDING', 'APPROVED', 'DISPUTED'] } },
      select: { id: true, transactionReference: true },
    });
    const byRef = new Map<string, string[]>();
    for (const r of rows) byRef.set(r.transactionReference!, [...(byRef.get(r.transactionReference!) ?? []), r.id]);
    const out = new Set<string>();
    for (const p of payments) {
      if (!p.transactionReference) continue;
      const ids = byRef.get(p.transactionReference) ?? [];
      if (ids.some((id) => id !== p.id)) out.add(p.id);
    }
    return out;
  }
}
