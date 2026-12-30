import { Controller, Get, Query } from '@nestjs/common';
import {
  reportPeriodQuerySchema,
  reportRowsQuerySchema,
  type ReportPeriodQuery,
  type ReportRowsQuery,
} from '@repairflow/contracts';
import { CurrentActor, type Actor } from '../actor.js';
import { ZodPipe } from '../validation.js';
import { ReportsService } from './reports.service.js';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('dashboard')
  dashboard(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(reportPeriodQuerySchema)) query: ReportPeriodQuery,
  ) {
    return this.reports.dashboard(actor, query);
  }

  @Get('revenue')
  revenue(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(reportRowsQuerySchema)) query: ReportRowsQuery,
  ) {
    return this.reports.revenue(actor, query);
  }

  @Get('repair-times')
  repairTimes(
    @CurrentActor() actor: Actor,
    @Query(new ZodPipe(reportRowsQuerySchema)) query: ReportRowsQuery,
  ) {
    return this.reports.repairTimes(actor, query);
  }
}
