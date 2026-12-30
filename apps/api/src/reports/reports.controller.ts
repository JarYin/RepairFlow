import { Controller, Get, Query } from '@nestjs/common';
import {
  reportPeriodQuerySchema,
  type ReportPeriodQuery,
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
}
