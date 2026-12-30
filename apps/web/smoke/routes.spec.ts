import { expect, test } from "@playwright/test";

// A route that the deploy does not have answers 404, one that it has answers 401 to
// someone who is not signed in. Each ticket that adds a route that can be read adds it
// here.
const SIGNED_IN_ONLY = [
  // Sprint 3
  "/api/parts",
  "/api/stock-movements",
  "/api/part-requests",
  "/api/notifications",
  "/api/work-orders/00000000-0000-4000-8000-000000000000/parts",
  // Sprint 4
  "/api/work-orders/00000000-0000-4000-8000-000000000000/quotations",
  "/api/work-orders/00000000-0000-4000-8000-000000000000/payments",
  "/api/work-orders/00000000-0000-4000-8000-000000000000/contact-tasks",
  "/api/portal/work-orders",
  "/api/portal/work-orders/00000000-0000-4000-8000-000000000000",
  "/api/portal/work-orders/00000000-0000-4000-8000-000000000000/quotations",
  // Sprint 5
  "/api/reports/dashboard",
  "/api/reports/revenue",
  "/api/reports/repair-times",
];

for (const path of SIGNED_IN_ONLY) {
  test(`GET ${path} is there and asks for a session`, async ({ request }) => {
    const response = await request.get(path);

    expect(response.status()).toBe(401);
  });
}

// A route that only changes data is asked without an Origin, which the API refuses
// with 403 before it looks for a session, or changes anything.
const CHANGES = [
  "quotations/00000000-0000-4000-8000-000000000000/approval",
  "quotations/00000000-0000-4000-8000-000000000000/rejection",
  "payments",
  "contact-tasks/00000000-0000-4000-8000-000000000000/close",
].map(
  (path) => `/api/work-orders/00000000-0000-4000-8000-000000000000/${path}`,
);
CHANGES.push("/api/customers/00000000-0000-4000-8000-000000000000/access-link");
for (const answer of ["approval", "rejection"]) {
  CHANGES.push(
    `/api/portal/work-orders/00000000-0000-4000-8000-000000000000/quotations/00000000-0000-4000-8000-000000000000/${answer}`,
  );
}

// Sprint 5
CHANGES.push("/api/auth/refresh/revoke");

for (const path of CHANGES) {
  test(`POST ${path} is there`, async ({ request }) => {
    const response = await request.post(path);

    expect(response.status()).toBe(403);
  });
}

// Where the Web sends the Users of a Suspended Shop.
test("GET /suspended is there", async ({ request }) => {
  const response = await request.get("/suspended");

  expect(response.status()).toBe(200);
});
