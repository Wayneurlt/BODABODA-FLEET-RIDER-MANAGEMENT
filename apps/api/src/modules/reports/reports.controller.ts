import { Controller, Get, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import { hasPermission } from '@bodamanager/shared';
import { dateOnly, reportQuery } from '@bodamanager/validation';
import { RequirePermission, Tenant, type TenantContext } from '../../common/context';
import { forbidden, notFound } from '../../common/errors';
import { PrismaService } from '../../common/prisma.service';
import { ZQuery } from '../../common/zod';
import { tablePdf, toCsv } from '../../services/documents';
import { sendPdf } from '../payments/payments.controller';
import { DashboardService } from '../dashboard/dashboard.service';
import { REPORT_KINDS, ReportsService, type ReportKind } from './reports.service';

const dashboardQuery = z.object({ date: dateOnly.optional() });

@Controller('org')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly dashboard: DashboardService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('dashboard')
  @RequirePermission('org.read')
  owner(@Tenant() ctx: TenantContext, @ZQuery(dashboardQuery) q: z.output<typeof dashboardQuery>) {
    return this.dashboard.owner(ctx, q.date);
  }

  @Get('reports/:kind')
  @RequirePermission('reports.read')
  async report(
    @Tenant() ctx: TenantContext,
    @Param('kind') kind: string,
    @ZQuery(reportQuery) q: z.output<typeof reportQuery>,
    @Res() res: Response,
  ) {
    if (!REPORT_KINDS.includes(kind as ReportKind)) throw notFound('Report');
    if (q.format !== 'json' && !hasPermission(ctx.role, 'reports.export')) throw forbidden('You cannot export reports');
    const result = await this.reports.run(ctx, kind as ReportKind, q);
    if (q.format === 'json') {
      res.json(result.json);
      return;
    }

    res.setHeader('Cache-Control', 'private, no-store');
    const filename = `${kind}-${new Date().toISOString().slice(0, 10)}`;
    if (q.format === 'csv') {
      const rows = result.totals ? [...result.rows, result.totals] : result.rows;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}.csv"`);
      res.send(toCsv(result.columns, rows));
      return;
    }
    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: ctx.organizationId }, select: { name: true } });
    sendPdf(res, await tablePdf(org.name, result.title, result.subtitle, result.columns, result.rows, result.totals), `${filename}.pdf`);
  }
}
