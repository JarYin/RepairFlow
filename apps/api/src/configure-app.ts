import type { INestApplication } from '@nestjs/common';
import { IMAGE_CONTENT_TYPES, MAX_IMAGE_BYTES } from '@repairflow/contracts';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';

/** HTTP setup shared by every way of starting the API, so tests see what production serves. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix('api');
  // Answers carry one User's data, so nothing in between may keep them.
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Only for photo uploads. The spike routes read their own raw bodies.
  app.use(
    '/api/work-orders',
    express.raw({ type: [...IMAGE_CONTENT_TYPES], limit: MAX_IMAGE_BYTES }),
  );
}
