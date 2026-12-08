import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import {
  MAX_IMAGES_PER_WORK_ORDER,
  type WorkOrderDetail,
} from '@repairflow/contracts';
import { and, count, eq } from 'drizzle-orm';
import { forbidUnless, type Actor } from '../actor.js';
import { DatabaseService } from '../database/database.service.js';
import { apiError } from '../errors.js';
import { BlobStore } from './blob-store.js';
import { canAddImage, canViewWorkOrders } from './work-orders.policy.js';
import { WorkOrdersService } from './work-orders.service.js';
import { workOrderImages } from './work-orders.tables.js';

// The bytes decide, not the header the client sent: these files are served back to
// browsers, and only a real image may be.
export function imageType(bytes: Buffer) {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    return { contentType: 'image/png', extension: 'png' };
  }
  if (
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return { contentType: 'image/webp', extension: 'webp' };
  }
  return null;
}

const unavailable = () =>
  apiError(503, 'IMAGES_UNAVAILABLE', 'ระบบรูปภาพใช้งานไม่ได้ชั่วคราว');

@Injectable()
export class ImagesService {
  private readonly logger = new Logger('ImagesService');

  constructor(
    private readonly database: DatabaseService,
    private readonly workOrders: WorkOrdersService,
    private readonly store: BlobStore,
  ) {}

  async add(
    actor: Actor,
    workOrderId: string,
    bytes: unknown,
  ): Promise<WorkOrderDetail> {
    forbidUnless(canViewWorkOrders(actor));
    const type = Buffer.isBuffer(bytes) ? imageType(bytes) : null;
    if (!type) {
      throw apiError(415, 'NOT_AN_IMAGE', 'รองรับเฉพาะ JPEG, PNG และ WebP');
    }
    // Locked until commit, so uploads at once cannot slip past the limit together.
    const order = await this.workOrders.find(workOrderId, { lock: true });
    forbidUnless(canAddImage(actor, order));
    const [{ total }] = await this.database.tx
      .select({ total: count() })
      .from(workOrderImages)
      .where(eq(workOrderImages.workOrderId, workOrderId));
    if (total >= MAX_IMAGES_PER_WORK_ORDER) {
      throw apiError(
        409,
        'TOO_MANY_IMAGES',
        `แนบรูปได้ไม่เกิน ${MAX_IMAGES_PER_WORK_ORDER} รูป`,
      );
    }

    const id = randomUUID();
    const pathname = `shops/${this.database.shopId}/work-orders/${workOrderId}/${id}.${type.extension}`;
    await this.database.tx.insert(workOrderImages).values({
      shopId: this.database.shopId,
      id,
      workOrderId,
      blobPathname: pathname,
      contentType: type.contentType,
      uploadedByUserId: actor.userId,
    });
    await this.workOrders.record(actor, workOrderId, 'work_order.image_added', {
      imageId: id,
    });
    // Last, so a failed upload rolls the row back and leaves no broken photo.
    try {
      await this.store.put(pathname, bytes as Buffer, type.contentType);
    } catch (error) {
      this.logger.error((error as Error).message);
      throw unavailable();
    }
    return this.workOrders.detail(actor, workOrderId);
  }

  async read(actor: Actor, workOrderId: string, imageId: string) {
    forbidUnless(canViewWorkOrders(actor));
    const [image] = await this.database.tx
      .select()
      .from(workOrderImages)
      .where(
        and(
          eq(workOrderImages.id, imageId),
          eq(workOrderImages.workOrderId, workOrderId),
        ),
      );
    if (!image) throw apiError(404, 'NOT_FOUND', 'ไม่พบรูป');
    const bytes = await this.store
      .read(image.blobPathname)
      .catch((error: Error) => {
        this.logger.error(error.message);
        return null;
      });
    if (!bytes) throw unavailable();
    return { bytes, contentType: image.contentType };
  }
}
