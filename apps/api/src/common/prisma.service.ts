import { Global, Injectable, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@bodamanager/database';

export type Tx = Prisma.TransactionClient;
/** Either the root client or a transaction client. */
export type Db = PrismaClient | Tx;

/**
 * Dashboards fire ~15 queries in parallel. Prisma's default pool (CPU cores × 2 + 1) makes the
 * tail wait for a second round trip, which costs ~180ms against a hosted database. A pooled
 * Neon/PgBouncer endpoint accepts far more client connections, so default to 25 unless the URL
 * sets its own connection_limit.
 */
function withPoolDefaults(url: string | undefined): string | undefined {
  if (!url) return url;
  try {
    const u = new URL(url);
    if (!u.searchParams.has('connection_limit')) u.searchParams.set('connection_limit', '25');
    return u.toString();
  } catch {
    return url;
  }
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor() {
    // QUERY_LOG=1 prints every query with its duration (dev profiling only).
    super({
      datasourceUrl: withPoolDefaults(process.env.DATABASE_URL),
      ...(process.env.QUERY_LOG === '1' ? { log: [{ emit: 'event' as const, level: 'query' as const }] } : {}),
    });
    if (process.env.QUERY_LOG === '1') {
      (this as unknown as PrismaClient<Prisma.PrismaClientOptions, 'query'>).$on('query', (e) => {
        console.log(`[query ${e.duration}ms @${e.timestamp.getTime() % 100000}] ${e.query.slice(0, 90)}`);
      });
    }
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    // Open a batch of pooled connections in the background: against a hosted database a new
    // TLS connection costs ~1.5s, which would otherwise land on the first user's request.
    if (process.env.NODE_ENV !== 'test') {
      void Promise.all(Array.from({ length: 12 }, () => this.$queryRaw`SELECT 1`)).catch(() => undefined);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Interactive transaction with generous limits for financial operations. */
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.$transaction(fn, { maxWait: 10_000, timeout: 30_000 });
  }
}

@Injectable()
export class ClockService {
  private fixed: Date | null = null;

  /** Current instant. Tests and the seed may pin it. */
  now(): Date {
    return this.fixed ? new Date(this.fixed.getTime()) : new Date();
  }

  set(at: Date | null): void {
    this.fixed = at ? new Date(at.getTime()) : null;
  }
}

@Global()
@Module({
  providers: [PrismaService, ClockService],
  exports: [PrismaService, ClockService],
})
export class CoreModule {}
