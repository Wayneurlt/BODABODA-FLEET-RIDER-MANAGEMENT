import { Injectable } from '@nestjs/common';
import type { Db } from '../common/prisma.service';

/** Atomic per-organisation sequences (receipt numbers, rider codes). Safe under concurrency. */
@Injectable()
export class CounterService {
  async next(db: Db, organizationId: string, key: string): Promise<number> {
    const rows = await db.$queryRaw<Array<{ value: number }>>`
      INSERT INTO "OrganizationCounter" ("organizationId", "key", "value")
      VALUES (${organizationId}, ${key}, 1)
      ON CONFLICT ("organizationId", "key") DO UPDATE SET "value" = "OrganizationCounter"."value" + 1
      RETURNING "value"`;
    return Number(rows[0]!.value);
  }

  async formatted(db: Db, organizationId: string, key: string, prefix: string, width: number): Promise<string> {
    const n = await this.next(db, organizationId, key);
    return `${prefix}-${String(n).padStart(width, '0')}`;
  }
}
