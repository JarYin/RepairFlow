import { createDocument, type ZodOpenApiPathsObject } from 'zod-openapi';
import { z } from 'zod';
import {
  loginRequestSchema,
  meSchema,
  recoverRequestSchema,
  recoveryCodesSchema,
  regenerateRecoveryCodesRequestSchema,
  signupRequestSchema,
  signupResponseSchema,
  useAccessLinkRequestSchema,
} from './auth.js';
import { apiErrorSchema, idempotencyKeySchema } from './common.js';
import { customerWithDevicesSchema } from './customers.js';
import { healthResponseSchema } from './health.js';
import {
  createPartRequestSchema,
  moveInQueueRequestSchema,
  partListQuerySchema,
  partSchema,
  queuedPartRequestSchema,
  receiveStockRequestSchema,
  stockActionRequestSchema,
  stockMovementListQuerySchema,
  stockMovementPageSchema,
  updatePartRequestSchema,
} from './inventory.js';
import {
  closeContactTaskRequestSchema,
  notificationListQuerySchema,
  notificationPageSchema,
  unreadNotificationsSchema,
  workOrderContactTasksSchema,
} from './notifications.js';
import { recordPaymentRequestSchema, workOrderPaymentsSchema } from './payments.js';
import {
  portalQuotationSchema,
  portalWorkOrderDetailSchema,
  portalWorkOrderListQuerySchema,
  portalWorkOrderPageSchema,
} from './portal.js';
import {
  quotationSchema,
  recordAnswerRequestSchema,
  sendQuotationRequestSchema,
} from './quotations.js';
import {
  dashboardSchema,
  repairTimePageSchema,
  reportPeriodQuerySchema,
  reportRowsQuerySchema,
  revenuePageSchema,
} from './reports.js';
import {
  accessLinkSchema,
  invitedUserSchema,
  inviteUserRequestSchema,
  technicianSchema,
  updateUserRequestSchema,
  userSchema,
} from './users.js';
import {
  issuePartsRequestSchema,
  markPartsDefectiveRequestSchema,
  returnPartsRequestSchema,
  workOrderPartsSchema,
} from './work-order-parts.js';
import {
  assignTechnicianRequestSchema,
  changeStatusRequestSchema,
  createWorkOrderRequestSchema,
  repairNotesRequestSchema,
  workOrderDetailSchema,
  workOrderListQuerySchema,
  workOrderPageSchema,
} from './work-orders.js';

const json = (schema: z.ZodType) => ({ content: { 'application/json': { schema } } });

interface Operation {
  summary: string;
  status?: number;
  body?: z.ZodType;
  response?: z.ZodType;
  query?: z.ZodObject;
  /** Requires an Idempotency-Key header. */
  idempotent?: boolean;
}

function operation(path: string, details: Operation) {
  const { summary, status = 200, body, response, query, idempotent } = details;
  const params = [...path.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
  return {
    summary,
    ...(body && { requestBody: json(body) }),
    ...((params.length > 0 || query || idempotent) && {
      requestParams: {
        ...(params.length > 0 && {
          path: z.object(Object.fromEntries(params.map((name) => [name, z.uuid()]))),
        }),
        ...(query && { query }),
        ...(idempotent && { header: z.object({ 'Idempotency-Key': idempotencyKeySchema }) }),
      },
    }),
    responses: {
      [status]: { description: summary, ...(response && json(response)) },
      ...(status !== 200 || body ? { '4XX': { description: 'Refused', ...json(apiErrorSchema) } } : {}),
    },
  };
}

type Method = 'get' | 'post' | 'put' | 'patch';

const ROUTES: [Method, string, Operation][] = [
  ['post', '/api/auth/signup', { summary: 'Sign up a Shop with its Owner', status: 201, body: signupRequestSchema, response: signupResponseSchema }],
  ['post', '/api/auth/login', { summary: 'Log in to a Shop', body: loginRequestSchema, response: meSchema }],
  ['post', '/api/auth/refresh', { summary: 'Rotate the refresh token', status: 204 }],
  ['post', '/api/auth/refresh/revoke', { summary: 'End the session of the refresh token', status: 204 }],
  ['post', '/api/auth/logout', { summary: 'End the session', status: 204 }],
  ['get', '/api/auth/me', { summary: 'The signed-in User and Shop', response: meSchema }],
  ['post', '/api/auth/access-link', { summary: 'Set a password with an invite or reset link', body: useAccessLinkRequestSchema, response: meSchema }],
  ['post', '/api/auth/recover', { summary: 'Recover an Owner with a recovery code', body: recoverRequestSchema, response: meSchema }],
  ['post', '/api/auth/recovery-codes', { summary: 'Replace the recovery codes', body: regenerateRecoveryCodesRequestSchema, response: recoveryCodesSchema }],
  ['get', '/api/users', { summary: 'Staff Users of the Shop', response: z.array(userSchema) }],
  ['post', '/api/users', { summary: 'Invite a staff User', status: 201, body: inviteUserRequestSchema, response: invitedUserSchema }],
  ['patch', '/api/users/{id}', { summary: 'Change a staff User', body: updateUserRequestSchema, response: userSchema }],
  ['post', '/api/users/{id}/access-link', { summary: 'Issue a new invite or reset link', status: 201, response: accessLinkSchema }],
  ['get', '/api/users/technicians', { summary: 'Technicians who can be assigned', response: z.array(technicianSchema) }],
  ['get', '/api/customers', { summary: 'Search Customers by name or phone', query: z.object({ q: z.string().optional() }), response: z.array(customerWithDevicesSchema) }],
  ['post', '/api/customers/{id}/access-link', { summary: "Invite a Customer to the Portal, or issue a new invite or reset link for the Customer's User", status: 201, response: invitedUserSchema }],
  ['get', '/api/parts', { summary: 'Parts with their stock levels', query: partListQuerySchema, response: z.array(partSchema) }],
  ['post', '/api/parts', { summary: 'Add a Part', status: 201, body: createPartRequestSchema, response: partSchema }],
  ['patch', '/api/parts/{id}', { summary: 'Change a Part', body: updatePartRequestSchema, response: partSchema }],
  ['post', '/api/parts/{id}/receipts', { summary: 'Receive stock of a Part', status: 201, body: receiveStockRequestSchema, response: partSchema, idempotent: true }],
  ['post', '/api/parts/{id}/movements', { summary: "Mark defective, inspect, send to or resolve with the vendor, scrap or adjust a Part's stock", status: 201, body: stockActionRequestSchema, response: partSchema }],
  ['get', '/api/stock-movements', { summary: 'Stock Movements, newest first', query: stockMovementListQuerySchema, response: stockMovementPageSchema }],
  ['get', '/api/part-requests', { summary: 'Part Requests waiting for stock, by Part and queue order', response: z.array(queuedPartRequestSchema) }],
  ['post', '/api/part-requests/{id}/move', { summary: "Move a Part Request one place in its Part's queue", status: 204, body: moveInQueueRequestSchema }],
  ['get', '/api/notifications', { summary: "The caller's Notifications, newest first", query: notificationListQuerySchema, response: notificationPageSchema }],
  ['get', '/api/notifications/unread-count', { summary: "How many of the caller's Notifications are unread", response: unreadNotificationsSchema }],
  ['post', '/api/notifications/{id}/read', { summary: 'Mark a Notification as read', status: 204 }],
  ['get', '/api/work-orders', { summary: 'Search and filter Work Orders', query: workOrderListQuerySchema, response: workOrderPageSchema }],
  ['post', '/api/work-orders', { summary: 'Open a Work Order', status: 201, body: createWorkOrderRequestSchema, response: workOrderDetailSchema }],
  ['get', '/api/work-orders/{id}', { summary: 'One Work Order', response: workOrderDetailSchema }],
  ['post', '/api/work-orders/{id}/status', { summary: 'Change the status', body: changeStatusRequestSchema, response: workOrderDetailSchema }],
  ['put', '/api/work-orders/{id}/technician', { summary: 'Assign a Technician', body: assignTechnicianRequestSchema, response: workOrderDetailSchema }],
  ['put', '/api/work-orders/{id}/repair-notes', { summary: 'Record the repair result', body: repairNotesRequestSchema, response: workOrderDetailSchema }],
  ['post', '/api/work-orders/{id}/images', { summary: 'Add a photo (raw image body)', status: 201, response: workOrderDetailSchema }],
  ['get', '/api/work-orders/{id}/images/{imageId}', { summary: 'Read a private photo' }],
  ['get', '/api/work-orders/{id}/quotations', { summary: 'Quotations of a Work Order, newest first', response: z.array(quotationSchema) }],
  ['post', '/api/work-orders/{id}/quotations', { summary: 'Send a Quotation, replacing the one still waiting for an answer', status: 201, body: sendQuotationRequestSchema, response: z.array(quotationSchema) }],
  ['post', '/api/work-orders/{id}/quotations/{quotationId}/approval', { summary: "Record a Customer's Approval, reserving the Parts", status: 201, body: recordAnswerRequestSchema, response: z.array(quotationSchema), idempotent: true }],
  ['post', '/api/work-orders/{id}/quotations/{quotationId}/rejection', { summary: "Record a Customer's rejection", body: recordAnswerRequestSchema, response: z.array(quotationSchema) }],
  ['get', '/api/work-orders/{id}/payments', { summary: 'Payments and Outstanding Balance of a Work Order', response: workOrderPaymentsSchema }],
  ['post', '/api/work-orders/{id}/payments', { summary: 'Record a Payment taken from the Customer', status: 201, body: recordPaymentRequestSchema, response: workOrderPaymentsSchema, idempotent: true }],
  ['get', '/api/work-orders/{id}/contact-tasks', { summary: 'Customer Contact Tasks of a Work Order', response: workOrderContactTasksSchema }],
  ['post', '/api/work-orders/{id}/contact-tasks/{taskId}/close', { summary: 'Close a Customer Contact Task with the channel used', body: closeContactTaskRequestSchema, response: workOrderContactTasksSchema }],
  ['get', '/api/work-orders/{id}/parts', { summary: 'Reservations and Part Requests of a Work Order', response: workOrderPartsSchema }],
  ['post', '/api/work-orders/{id}/parts/issues', { summary: 'Issue reserved Parts, all lines or none', status: 201, body: issuePartsRequestSchema, response: workOrderPartsSchema, idempotent: true }],
  ['post', '/api/work-orders/{id}/parts/returns', { summary: 'Return unused issued Parts to Available', status: 201, body: returnPartsRequestSchema, response: workOrderPartsSchema }],
  ['post', '/api/work-orders/{id}/parts/defects', { summary: 'Quarantine issued Parts found defective, and reserve replacements', status: 201, body: markPartsDefectiveRequestSchema, response: workOrderPartsSchema }],
  ['get', '/api/portal/work-orders', { summary: "A Customer's own Work Orders, newest first", query: portalWorkOrderListQuerySchema, response: portalWorkOrderPageSchema }],
  ['get', '/api/portal/work-orders/{id}', { summary: "One of the Customer's own Work Orders with its Status History", response: portalWorkOrderDetailSchema }],
  ['get', '/api/portal/work-orders/{id}/quotations', { summary: "Quotations of the Customer's own Work Order, newest first", response: z.array(portalQuotationSchema) }],
  ['post', '/api/portal/work-orders/{id}/quotations/{quotationId}/approval', { summary: 'Approve a Quotation as the Customer, reserving the Parts', status: 201, response: z.array(portalQuotationSchema), idempotent: true }],
  ['post', '/api/portal/work-orders/{id}/quotations/{quotationId}/rejection', { summary: 'Reject a Quotation as the Customer', response: z.array(portalQuotationSchema) }],
  ['get', '/api/reports/dashboard', { summary: "The numbers of the Owner's Dashboard", query: reportPeriodQuerySchema, response: dashboardSchema }],
  ['get', '/api/reports/revenue', { summary: 'The Payments behind the revenue, newest first', query: reportRowsQuerySchema, response: revenuePageSchema }],
  ['get', '/api/reports/repair-times', { summary: 'The repairs behind the average repair time, newest first', query: reportRowsQuerySchema, response: repairTimePageSchema }],
];

export function buildOpenApiDocument(): ReturnType<typeof createDocument> {
  const paths: ZodOpenApiPathsObject = {
    '/api/health': {
      get: {
        summary: 'Report that the API is up, without touching the database',
        responses: {
          200: { description: 'The API is up', ...json(healthResponseSchema) },
        },
      },
    },
  };
  for (const [method, path, details] of ROUTES) {
    paths[path] = { ...paths[path], [method]: operation(path, details) };
  }

  return createDocument({
    openapi: '3.1.0',
    info: { title: 'RepairFlow API', version: '0.1.0' },
    paths,
  });
}
