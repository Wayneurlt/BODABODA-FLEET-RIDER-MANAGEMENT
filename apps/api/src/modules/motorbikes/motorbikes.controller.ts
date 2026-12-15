import { Controller, Get, HttpCode, Param, Patch, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import {
  assignmentListQuery,
  createAssignmentSchema,
  createMotorbikeSchema,
  dateOnly,
  endAssignmentSchema,
  expenseListQuery,
  incidentListQuery,
  motorbikeDocumentSchema,
  motorbikeListQuery,
  motorbikeStatusSchema,
  pagination,
  paymentListQuery,
  updateMotorbikeSchema,
} from '@bodamanager/validation';
import { RequirePermission, Tenant, type TenantContext } from '../../common/context';
import { ZBody, ZQuery } from '../../common/zod';
import { MAX_UPLOAD_BYTES, type IncomingFile } from '../../services/files.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { FleetOpsService } from '../fleet-ops/fleet-ops.service';
import { PaymentsService } from '../payments/payments.service';
import { MotorbikesService } from './motorbikes.service';

const rangeQuery = z.object({ from: dateOnly.optional(), to: dateOnly.optional() });

@Controller('org/motorbikes')
export class MotorbikesController {
  constructor(
    private readonly motorbikes: MotorbikesService,
    private readonly assignments: AssignmentsService,
    private readonly payments: PaymentsService,
    private readonly fleet: FleetOpsService,
  ) {}

  @Get()
  @RequirePermission('motorbikes.read')
  list(@Tenant() ctx: TenantContext, @ZQuery(motorbikeListQuery) q: z.output<typeof motorbikeListQuery>) {
    return this.motorbikes.list(ctx, q);
  }

  @Post()
  @RequirePermission('motorbikes.write')
  create(@Tenant() ctx: TenantContext, @ZBody(createMotorbikeSchema) body: z.output<typeof createMotorbikeSchema>) {
    return this.motorbikes.create(ctx, body);
  }

  @Get(':id')
  @RequirePermission('motorbikes.read')
  detail(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.motorbikes.detail(ctx, id);
  }

  @Patch(':id')
  @RequirePermission('motorbikes.write')
  update(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(updateMotorbikeSchema) body: z.output<typeof updateMotorbikeSchema>) {
    return this.motorbikes.update(ctx, id, body);
  }

  @HttpCode(200)
  @Post(':id/status')
  @RequirePermission('motorbikes.write')
  status(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(motorbikeStatusSchema) body: z.output<typeof motorbikeStatusSchema>) {
    return this.motorbikes.changeStatus(ctx, id, body);
  }

  @Get(':id/assignments')
  @RequirePermission('motorbikes.read')
  async assignmentHistory(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(pagination) q: z.output<typeof pagination>) {
    await this.motorbikes.find(ctx, id);
    return this.assignments.list(ctx, { ...q, motorbikeId: id });
  }

  @Get(':id/payments')
  @RequirePermission('payments.read')
  async paymentHistory(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(paymentListQuery) q: z.output<typeof paymentListQuery>) {
    await this.motorbikes.find(ctx, id);
    return this.payments.list(ctx, { ...q, motorbikeId: id });
  }

  @Get(':id/maintenance')
  @RequirePermission('fleetops.read')
  async maintenance(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(pagination) q: z.output<typeof pagination>) {
    await this.motorbikes.find(ctx, id);
    return this.fleet.records(ctx, { ...q, motorbikeId: id });
  }

  @Get(':id/expenses')
  @RequirePermission('fleetops.read')
  async expenses(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(expenseListQuery) q: z.output<typeof expenseListQuery>) {
    await this.motorbikes.find(ctx, id);
    return this.fleet.expenses(ctx, { ...q, motorbikeId: id });
  }

  @Get(':id/incidents')
  @RequirePermission('fleetops.read')
  async incidents(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(incidentListQuery) q: z.output<typeof incidentListQuery>) {
    await this.motorbikes.find(ctx, id);
    return this.fleet.incidents(ctx, { ...q, motorbikeId: id });
  }

  @Get(':id/documents')
  @RequirePermission('motorbikes.read')
  documents(@Tenant() ctx: TenantContext, @Param('id') id: string) {
    return this.motorbikes.documents(ctx, id);
  }

  @Post(':id/documents')
  @RequirePermission('files.upload')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES } }))
  addDocument(
    @Tenant() ctx: TenantContext,
    @Param('id') id: string,
    @UploadedFile() file: IncomingFile | undefined,
    @ZBody(motorbikeDocumentSchema) body: z.output<typeof motorbikeDocumentSchema>,
  ) {
    return this.motorbikes.addDocument(ctx, id, file, body);
  }

  @Get(':id/performance')
  @RequirePermission('reports.read')
  performance(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZQuery(rangeQuery) q: z.output<typeof rangeQuery>) {
    return this.motorbikes.performance(ctx, id, q.from, q.to);
  }
}

@Controller('org/assignments')
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get()
  @RequirePermission('motorbikes.read')
  list(@Tenant() ctx: TenantContext, @ZQuery(assignmentListQuery) q: z.output<typeof assignmentListQuery>) {
    return this.assignments.list(ctx, q);
  }

  @Post()
  @RequirePermission('assignments.manage')
  create(@Tenant() ctx: TenantContext, @ZBody(createAssignmentSchema) body: z.output<typeof createAssignmentSchema>) {
    return this.assignments.create(ctx, body);
  }

  @HttpCode(200)
  @Post(':id/end')
  @RequirePermission('assignments.manage')
  end(@Tenant() ctx: TenantContext, @Param('id') id: string, @ZBody(endAssignmentSchema) body: z.output<typeof endAssignmentSchema>) {
    return this.assignments.end(ctx, id, body);
  }
}
