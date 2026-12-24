import { Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { z } from 'zod';
import {
  expenseListQuery,
  expenseSchema,
  incidentListQuery,
  incidentSchema,
  maintenanceRecordSchema,
  maintenanceScheduleSchema,
  pagination,
  updateIncidentSchema,
  updateMaintenanceRecordSchema,
  voidExpenseSchema,
} from '@endeshapay/validation';
import { RequirePermission, Tenant, type TenantContext } from '../../common/context';
import { ZBody, ZQuery } from '../../common/zod';
import { FleetOpsService } from './fleet-ops.service';

const bikeFilter = z.object({ motorbikeId: z.string().optional() });
const recordQuery = pagination.extend({ motorbikeId: z.string().optional(), q: z.string().trim().max(100).optional() });
const alertQuery = z.object({ withinDays: z.coerce.number().int().min(0).max(365).default(14) });
// Rebuilt from the shape so the create-time refinement (one interval required) does not apply to partial updates.
const scheduleUpdate = z.object(maintenanceScheduleSchema.shape).omit({ motorbikeId: true }).partial();

@Controller('org')
export class FleetOpsController {
  constructor(private readonly ops: FleetOpsService) {}

  @Get('maintenance/schedules')
  @RequirePermission('fleetops.read')
  schedules(@Tenant() ctx: TenantContext, @ZQuery(bikeFilter) q: z.output<typeof bikeFilter>) {
    return this.ops.schedules(ctx, q.motorbikeId);
  }

  @Post('maintenance/schedules')
  @RequirePermission('fleetops.write')
  createSchedule(@Tenant() ctx: TenantContext, @ZBody(maintenanceScheduleSchema) body: z.output<typeof maintenanceScheduleSchema>) {
    return this.ops.createSchedule(ctx, body);
  }

  @Patch('maintenance/schedules/:id')
  @RequirePermission('fleetops.write')
  updateSchedule(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(scheduleUpdate) body: Partial<z.output<typeof maintenanceScheduleSchema>>) {
    return this.ops.updateSchedule(ctx, id, body);
  }

  @Get('maintenance/alerts')
  @RequirePermission('fleetops.read')
  alerts(@Tenant() ctx: TenantContext, @ZQuery(alertQuery) q: z.output<typeof alertQuery>) {
    return this.ops.alerts(ctx, q.withinDays);
  }

  @Get('maintenance/records')
  @RequirePermission('fleetops.read')
  records(@Tenant() ctx: TenantContext, @ZQuery(recordQuery) q: z.output<typeof recordQuery>) {
    return this.ops.records(ctx, q);
  }

  @Post('maintenance/records')
  @RequirePermission('fleetops.write')
  createRecord(@Tenant() ctx: TenantContext, @ZBody(maintenanceRecordSchema) body: z.output<typeof maintenanceRecordSchema>) {
    return this.ops.createRecord(ctx, body);
  }

  @Patch('maintenance/records/:id')
  @RequirePermission('fleetops.write')
  updateRecord(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(updateMaintenanceRecordSchema) body: z.output<typeof updateMaintenanceRecordSchema>) {
    return this.ops.updateRecord(ctx, id, body);
  }

  /** A rider logged what they paid: the owner books it as an expense. */
  @HttpCode(200)
  @Post('maintenance/records/:id/add-to-expenses')
  @RequirePermission('fleetops.write')
  addToExpenses(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.ops.addRecordToExpenses(ctx, id);
  }

  @Get('expenses')
  @RequirePermission('fleetops.read')
  expenses(@Tenant() ctx: TenantContext, @ZQuery(expenseListQuery) q: z.output<typeof expenseListQuery>) {
    return this.ops.expenses(ctx, q);
  }

  @Post('expenses')
  @RequirePermission('fleetops.write')
  createExpense(@Tenant() ctx: TenantContext, @ZBody(expenseSchema) body: z.output<typeof expenseSchema>) {
    return this.ops.createExpense(ctx, body);
  }

  @HttpCode(200)
  @Post('expenses/:id/void')
  @RequirePermission('expenses.void')
  voidExpense(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(voidExpenseSchema) body: z.output<typeof voidExpenseSchema>) {
    return this.ops.voidExpense(ctx, id, body.reason);
  }

  @Get('incidents')
  @RequirePermission('fleetops.read')
  incidents(@Tenant() ctx: TenantContext, @ZQuery(incidentListQuery) q: z.output<typeof incidentListQuery>) {
    return this.ops.incidents(ctx, q);
  }

  @Post('incidents')
  @RequirePermission('fleetops.write')
  createIncident(@Tenant() ctx: TenantContext, @ZBody(incidentSchema) body: z.output<typeof incidentSchema>) {
    return this.ops.createIncident(ctx, body);
  }

  @Patch('incidents/:id')
  @RequirePermission('fleetops.write')
  updateIncident(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(updateIncidentSchema) body: z.output<typeof updateIncidentSchema>) {
    return this.ops.updateIncident(ctx, id, body);
  }
}
