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
];

for (const path of SIGNED_IN_ONLY) {
  test(`GET ${path} is there and asks for a session`, async ({ request }) => {
    const response = await request.get(path);

    expect(response.status()).toBe(401);
  });
}
