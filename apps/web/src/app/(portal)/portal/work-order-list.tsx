"use client";

import type { PortalWorkOrderPage } from "@repairflow/contracts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, ErrorNote, StatusBadge } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { date } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";

/** The Customer's own Work Orders, a group for each Device. */
export function WorkOrderList() {
  const router = useRouter();
  const page = Number(useSearchParams().get("page") ?? 1) || 1;
  const { data, error } = useLoad<PortalWorkOrderPage>(
    `/api/portal/work-orders?page=${page}`,
  );

  // The API lists newest first, so a Device sits where its newest job is.
  const devices = new Map<string, PortalWorkOrderPage["items"]>();
  for (const order of data?.items ?? []) {
    devices.set(order.device.id, [
      ...(devices.get(order.device.id) ?? []),
      order,
    ]);
  }
  const goTo = (target: number) => router.push(`/portal?page=${target}`);

  return (
    <>
      <h1 className="text-2xl font-semibold">งานซ่อมของฉัน</h1>
      <ErrorNote>{error ? errorMessage(error) : null}</ErrorNote>
      {data?.total === 0 && (
        <p className="text-sm text-neutral-500">ยังไม่มีงานซ่อม</p>
      )}
      {[...devices.values()].map((orders) => {
        const { device } = orders[0];
        return (
          <section key={device.id} className="space-y-2">
            <h2 className="font-semibold">
              {[device.brand, device.model].filter(Boolean).join(" ")}
            </h2>
            <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {orders.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-1 p-3 text-sm"
                >
                  <strong>WO-{order.number}</strong>
                  <StatusBadge status={order.status} />
                  <span className="text-neutral-500">
                    {order.promisedDate
                      ? `นัดรับ ${date(order.promisedDate)}`
                      : "ยังไม่มีวันนัด"}
                  </span>
                  <span className="text-neutral-500">
                    ช่าง {order.technician?.displayName ?? "ยังไม่มอบหมาย"}
                  </span>
                  <Link
                    className="ml-auto text-blue-600 underline"
                    href={`/portal/work-orders/${order.id}`}
                  >
                    เปิด
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {data && data.total > data.pageSize && (
        <div className="flex items-center gap-3 text-sm">
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => goTo(page - 1)}
          >
            ก่อนหน้า
          </Button>
          หน้า {page} จาก {Math.ceil(data.total / data.pageSize)}
          <Button
            variant="secondary"
            disabled={page * data.pageSize >= data.total}
            onClick={() => goTo(page + 1)}
          >
            ถัดไป
          </Button>
        </div>
      )}
    </>
  );
}
