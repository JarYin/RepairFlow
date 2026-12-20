"use client";

import {
  paymentMethodSchema,
  type PaymentMethod,
  type WorkOrderDetail,
  type WorkOrderPayments,
} from "@repairflow/contracts";
import { useRef, useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Field, Input, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime, toBaht, toSatang } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { useMe } from "../../staff-shell";

const METHOD_TEXT: Record<PaymentMethod, string> = {
  CASH: "เงินสด",
  BANK_TRANSFER: "โอนเงิน",
  CARD: "บัตร",
  OTHER: "อื่น ๆ",
};

/**
 * Section F of the Work Order: what the Customer is charged, what was paid, what is
 * still owed, the form for taking more and the button that returns the device. The API
 * decides whether a Payment or DELIVERED is accepted; this only shows what would be.
 */
export function PaymentSection({
  order,
  path,
  onOrderChange,
}: {
  order: WorkOrderDetail;
  path: string;
  onOrderChange: (order: WorkOrderDetail) => void;
}) {
  const me = useMe();
  // A new status, or a Quotation answered, changes what is charged and what is allowed.
  const payments = useLoad<WorkOrderPayments>(
    `${path}/payments`,
    `${order.status}:${order.allowed.statuses.join()}`,
  );
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  // One key for each Payment being tried. Pressing again, or trying again after the
  // reply was lost, sends the same key, so the money is taken once (AC-06). A different
  // amount or method is a different Payment, so it gets its own.
  const keys = useRef(new Map<string, string>());

  const data = payments.data;
  const canDeliver = order.allowed.statuses.includes("DELIVERED");
  // Before anything is approved there is nothing to say, and no way to pay.
  if (
    !data ||
    (data.approvedTotalSatang === 0 &&
      data.payments.length === 0 &&
      !data.canRecordPayment &&
      !canDeliver)
  ) {
    return payments.error != null ? (
      <ErrorNote>{errorMessage(payments.error)}</ErrorNote>
    ) : null;
  }

  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const amountSatang = toSatang(String(values.get("amount")));
    const method = String(values.get("method")) as PaymentMethod;
    const attempt = `${amountSatang}:${method}`;
    if (!keys.current.has(attempt)) {
      keys.current.set(attempt, crypto.randomUUID());
    }
    setBusy(true);
    setProblem(undefined);
    try {
      payments.setData(
        await api<WorkOrderPayments>(
          "POST",
          `${path}/payments`,
          { amountSatang, method },
          { idempotencyKey: keys.current.get(attempt) },
        ),
      );
      keys.current.delete(attempt);
      form.reset();
      // What is owed decides whether the device can go back.
      onOrderChange(await api<WorkOrderDetail>("GET", path));
    } catch (failure) {
      setProblem(errorMessage(failure));
      // A refusal may mean the balance changed under us.
      payments.reload();
    }
    setBusy(false);
  }

  async function deliver() {
    setBusy(true);
    setProblem(undefined);
    try {
      onOrderChange(
        await api<WorkOrderDetail>("POST", `${path}/status`, {
          to: "DELIVERED",
        }),
      );
    } catch (failure) {
      setProblem(errorMessage(failure));
      payments.reload();
    }
    setBusy(false);
  }

  const owed = data.outstandingBalanceSatang;
  return (
    <Card title="Payment">
      <ErrorNote>{problem}</ErrorNote>
      <div className="space-y-1 text-sm">
        <p>
          ยอด Quotation ที่อนุมัติ <strong>{toBaht(data.approvedTotalSatang)}</strong>
        </p>
        {/* A cancelled job is charged only for the Parts it was issued (AC-30). */}
        {data.chargedSatang !== data.approvedTotalSatang && (
          <p>
            ยอดที่คิดจริง (เฉพาะ Part ที่เบิกแล้ว){" "}
            <strong>{toBaht(data.chargedSatang)}</strong>
          </p>
        )}
      </div>
      <ul aria-label="Payments" className="space-y-1 text-sm">
        {data.payments.map((payment) => (
          <li key={payment.id}>
            −{toBaht(payment.amountSatang)} ({METHOD_TEXT[payment.method]},{" "}
            {payment.receivedBy}, {dateTime(payment.receivedAt)})
          </li>
        ))}
      </ul>
      {data.payments.length === 0 && (
        <p className="text-sm text-neutral-500">ยังไม่มีการรับเงิน</p>
      )}
      <p className="text-sm">
        {owed < 0 ? (
          <>
            ร้านต้องคืนเงินให้ Customer <strong>{toBaht(-owed)}</strong>
          </>
        ) : (
          <>
            ยอดค้างชำระ <strong>{toBaht(owed)}</strong>
          </>
        )}
      </p>

      {data.canRecordPayment && (
        <form
          onSubmit={(event) => void record(event)}
          aria-label="บันทึก Payment"
          className="flex flex-wrap items-end gap-3"
        >
          <Field label="จำนวนเงิน (บาท)">
            <Input
              name="amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              required
            />
          </Field>
          <Field label="วิธีรับเงิน">
            <Select name="method" defaultValue="CASH" required>
              {paymentMethodSchema.options.map((method) => (
                <option key={method} value={method}>
                  {METHOD_TEXT[method]}
                </option>
              ))}
            </Select>
          </Field>
          <span className="pb-2 text-sm text-neutral-500">
            รับโดย {me.user.displayName}
          </span>
          <Button type="submit" disabled={busy}>
            บันทึก Payment
          </Button>
        </form>
      )}

      {/* Offered only when the API would accept it: nothing owed (AC-31, AC-35). */}
      {canDeliver && (
        <div>
          <Button disabled={busy} onClick={() => void deliver()}>
            → คืนเครื่องแล้ว
          </Button>
        </div>
      )}
    </Card>
  );
}
