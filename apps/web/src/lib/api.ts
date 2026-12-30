import {
  apiErrorSchema,
  CSRF_COOKIE,
  CSRF_HEADER,
  IDEMPOTENCY_HEADER,
} from "@repairflow/contracts";
import { z } from "zod";

// Zod would otherwise compile with `new Function`, which the CSP refuses.
z.config({ jitless: true });

export const SUSPENDED_PATH = "/suspended";

// Getting in says why it was refused where the form is, and getting out must not be
// interrupted. Any other request comes from a page that a Suspended Shop has no use of.
const HANDLES_SUSPENDED_ITSELF = new Set([
  "/api/auth/login",
  "/api/auth/access-link",
  "/api/auth/recover",
  "/api/auth/logout",
  "/api/auth/refresh/revoke",
]);

export class ApiFailure extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH";

const csrfToken = () =>
  document.cookie
    .split("; ")
    .find((pair) => pair.startsWith(`${CSRF_COOKIE}=`))
    ?.slice(CSRF_COOKIE.length + 1) ?? "";

function send(
  method: Method,
  path: string,
  body?: unknown,
  idempotencyKey?: string,
) {
  const headers: Record<string, string> = {};
  if (idempotencyKey) headers[IDEMPOTENCY_HEADER] = idempotencyKey;
  if (method !== "GET") headers[CSRF_HEADER] = csrfToken();
  let payload: BodyInit | undefined;
  if (body instanceof Blob) {
    headers["content-type"] = body.type;
    payload = body;
  } else if (body !== undefined) {
    headers["content-type"] = "application/json";
    payload = JSON.stringify(body);
  }
  return fetch(path, { method, headers, body: payload });
}

async function failureOf(response: Response): Promise<ApiFailure> {
  const parsed = apiErrorSchema.safeParse(
    await response.json().catch(() => null),
  );
  return new ApiFailure(
    response.status,
    (parsed.success && parsed.data.code) || "ERROR",
    parsed.success ? parsed.data.message : "เกิดข้อผิดพลาด กรุณาลองใหม่",
  );
}

// Refresh tokens are single use, and using one twice ends the session. So one tab at a
// time refreshes, and the others find the new cookies already there.
const oneAtATime = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks
    ? (navigator.locks.request("repairflow-refresh", work) as Promise<T>)
    : work();

export async function api<T = void>(
  method: Method,
  path: string,
  body?: unknown,
  /** For routes that refuse to do the same thing twice. */
  { idempotencyKey }: { idempotencyKey?: string } = {},
): Promise<T> {
  const attempt = () => send(method, path, body, idempotencyKey);
  let response = await attempt();
  let failure = response.ok ? null : await failureOf(response);

  // A 401 means nothing ran, so sending the same request again is safe.
  if (failure?.code === "UNAUTHENTICATED") {
    response = await oneAtATime(async () => {
      const again = await attempt();
      if (again.status !== 401) return again;
      const refreshed = await send("POST", "/api/auth/refresh");
      return refreshed.ok ? attempt() : refreshed;
    });
    failure = response.ok ? null : await failureOf(response);
  }

  if (
    failure?.code === "SHOP_SUSPENDED" &&
    !HANDLES_SUSPENDED_ITSELF.has(path) &&
    window.location.pathname !== SUSPENDED_PATH
  ) {
    // A full load, so nothing of the Shop stays on the screen or in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(SUSPENDED_PATH);
  }
  if (failure) throw failure;
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const errorMessage = (error: unknown) =>
  error instanceof ApiFailure
    ? error.message
    : "ติดต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่";
