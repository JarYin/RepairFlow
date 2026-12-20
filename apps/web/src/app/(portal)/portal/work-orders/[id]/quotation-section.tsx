"use client";

import type {
  PortalQuotation,
  PortalWorkOrderDetail,
} from "@repairflow/contracts";
import { useRef, useState } from "react";
import { Button, Card, ErrorNote } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import {
  CHANNEL_TEXT,
  date,
  dateTime,
  QUOTATION_STATUS_TEXT,
  toBaht,
} from "@/lib/labels";
import { useLoad } from "@/lib/use-load";

type Decision = "approval" | "rejection";

/**
 * The Customer's Quotations, and the buttons to answer one. The API says which can
 * still be answered (`canAnswer`) and checks every answer; this only shows the result.
 */
export function QuotationSection({
  order,
  path,
  onOrderChange,
}: {
  order: PortalWorkOrderDetail;
  path: string;
  onOrderChange: (order: PortalWorkOrderDetail) => void;
}) {
  const quotations = useLoad<PortalQuotation[]>(
    `${path}/quotations`,
    order.status,
  );
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  // One key for each approval being tried. Pressing again, or trying again after the
  // reply was lost, sends the same key, so the answer is given once (AC-06).
  const keys = useRef(new Map<string, string>());

  // An answer changes the Work Order's status, and a failed one may mean it changed
  // under us. Either way the page shows what is true now.
  async function refreshOrder() {
    try {
      onOrderChange(await api<PortalWorkOrderDetail>("GET", path));
    } catch {
      // The page keeps what it has; the next action loads it again.
    }
  }

  async function answer(quotation: PortalQuotation, decision: Decision) {
    const attempt = `${quotation.id}:${decision}`;
    if (decision === "approval" && !keys.current.has(attempt)) {
      keys.current.set(attempt, crypto.randomUUID());
    }
    setBusy(true);
    setProblem(undefined);
    try {
      quotations.setData(
        await api<PortalQuotation[]>(
          "POST",
          `${path}/quotations/${quotation.id}/${decision}`,
          undefined,
          { idempotencyKey: keys.current.get(attempt) },
        ),
      );
      keys.current.delete(attempt);
    } catch (failure) {
      setProblem(errorMessage(failure));
      quotations.reload();
    }
    await refreshOrder();
    setBusy(false);
  }

  const list = quotations.data;
  return (
    <Card title="Quotation">
      <ErrorNote>{problem}</ErrorNote>
      {quotations.error != null && (
        <ErrorNote>{errorMessage(quotations.error)}</ErrorNote>
      )}
      {list?.length === 0 && (
        <p className="text-sm text-neutral-500">ยังไม่มี Quotation</p>
      )}
      <ul aria-label="Quotations" className="space-y-3">
        {list?.map((quotation, index) => (
          <li
            key={quotation.id}
            className="space-y-1 rounded-md border border-neutral-200 p-3 text-sm dark:border-neutral-800"
          >
            <div className="flex flex-wrap items-center gap-x-3">
              <strong>v{list.length - index}</strong>{" "}
              <span>{QUOTATION_STATUS_TEXT[quotation.status]}</span>
              {quotation.expired && quotation.status === "SENT" && (
                <span className="font-medium text-red-600">หมดอายุแล้ว</span>
              )}
              <span>หมดอายุ {date(quotation.expiresOn)}</span>
            </div>
            <table className="w-full text-neutral-600 dark:text-neutral-400">
              <tbody>
                {quotation.items.map((item, row) => (
                  <tr key={row}>
                    <td>
                      {item.description}
                      {item.quantity > 1 && ` × ${item.quantity}`}
                    </td>
                    <td className="text-right">
                      {toBaht(item.unitPriceSatang * item.quantity)}
                    </td>
                  </tr>
                ))}
                <tr className="font-medium text-foreground">
                  <td>ยอดรวม</td>
                  <td className="text-right">{toBaht(quotation.totalSatang)}</td>
                </tr>
              </tbody>
            </table>
            {quotation.decision && (
              <p>
                {quotation.status === "REJECTED" ? "ปฏิเสธ" : "อนุมัติ"}ทาง{" "}
                {CHANNEL_TEXT[quotation.decision.channel]} ·{" "}
                {dateTime(quotation.decision.decidedAt)}
              </p>
            )}
            {/* Superseded, answered and expired ones have nothing left to reply (AC-12, AC-17). */}
            {quotation.canAnswer && (
              <div className="flex gap-3 pt-2">
                <Button
                  disabled={busy}
                  onClick={() => void answer(quotation, "approval")}
                >
                  อนุมัติ
                </Button>
                <Button
                  variant="danger"
                  disabled={busy}
                  onClick={() => void answer(quotation, "rejection")}
                >
                  ปฏิเสธ
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
