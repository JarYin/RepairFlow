import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import { auditLogs } from './audit-logs.tables.js';

export interface AuditEntry {
  /** Null when the system acts, or no User is signed in. */
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId?: string;
  details?: Record<string, unknown>;
}

@Injectable()
export class AuditLogsService {
  constructor(private readonly database: DatabaseService) {}

  /** Written in the caller's transaction, so no change commits without its record. */
  async record({ details = {}, ...entry }: AuditEntry): Promise<void> {
    await this.database.tx
      .insert(auditLogs)
      .values({ shopId: this.database.shopId, ...entry, details });
  }
}
