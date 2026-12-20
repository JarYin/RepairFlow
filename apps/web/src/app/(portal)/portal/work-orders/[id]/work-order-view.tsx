"use client";

import type { PortalWorkOrderDetail } from "@repairflow/contracts";
import Link from "next/link";
import { Card, ErrorNote, StatusBadge } from "@/components/ui";
import { ApiFailure, errorMessage } from "@/lib/api";
import { date, dateTime, STATUS_LABELS } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { QuotationSection } from "./quotation-section";

/**
 * One of the Customer's Work Orders: where it stands, its Quotations and its Status
 * History. A job that is not theirs reads the same as one that is not there (AC-04).
 */
export function WorkOrderView({ id }: { id: string }) {
  const path = `/api/portal/work-orders/${id}`;
  const { data: order, error, setData } =
    useLoad<PortalWorkOrderDetail>(path);

  const notFound =
    error instanceof ApiFailure && (error.status === 404 || error.status === 400);
  if (notFound) {
    return (
      <>
        <ErrorNote>ไม่พบงานซ่อมนี้</ErrorNote>
        <Link className="text-sm text-blue-600 underline" href="/portal">
          กลับไปงานซ่อมของฉัน
        </Link>
      </>
    );
  }
  if (error) return <ErrorNote>{errorMessage(error)}</ErrorNote>;
  if (!order) return <p>กำลังโหลด…</p>;

  const { device } = order;
  return (
    <>
      <Link className="text-sm text-blue-600 underline" href="/portal">
        ← งานซ่อมของฉัน
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">WO-{order.number}</h1>
        <StatusBadge status={order.status} />
      </div>

      <Card>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-neutral-500">เครื่อง</dt>
            <dd>{[device.brand, device.model].filter(Boolean).join(" ")}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">อาการเสีย</dt>
            <dd>{order.problemDescription}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">สถานะ</dt>
            <dd>{STATUS_LABELS[order.status]}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">ช่าง</dt>
            <dd>{order.technician?.displayName ?? "ยังไม่มอบหมาย"}</dd>
          </div>
          <div>
            <dt className="text-neutral-500">วันนัดรับ</dt>
            <dd>{order.promisedDate ? date(order.promisedDate) : "-"}</dd>
          </div>
        </dl>
      </Card>

      <QuotationSection order={order} path={path} onOrderChange={setData} />

      <Card title="Status History">
        <ul aria-label="Status History" className="space-y-1 text-sm">
          {order.history.map((entry) => (
            <li key={`${entry.changedAt}:${entry.to}`}>
              <span className="text-neutral-500">
                {dateTime(entry.changedAt)}
              </span>{" "}
              {entry.from ? STATUS_LABELS[entry.from] : "(เปิดงาน)"} →{" "}
              {STATUS_LABELS[entry.to]}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
