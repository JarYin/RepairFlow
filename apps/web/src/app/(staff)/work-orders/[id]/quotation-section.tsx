"use client";

import type {
  DecisionChannel,
  Quotation,
  QuotationStatus,
  WorkOrderDetail,
  WorkOrderParts,
} from "@repairflow/contracts";
import { useRef, useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Field, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { date, dateTime, toBaht } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { useMe } from "../../staff-shell";
import { QuotationForm } from "./quotation-form";

const STATUS_TEXT: Record<QuotationStatus, string> = {
  DRAFT: "ร่าง",
  SENT: "รอคำตอบ",
  APPROVED: "อนุมัติแล้ว",
  REJECTED: "ปฏิเสธแล้ว",
  SUPERSEDED: "ถูกแทนแล้ว",
};

const CHANNEL_TEXT: Record<DecisionChannel, string> = {
  PORTAL: "Portal",
  PHONE: "โทรศัพท์",
  WALK_IN: "มาที่ร้าน",
  OTHER: "อื่น ๆ",
};

// Where a Quotation can be sent from: the first, an extra one, or one that replaces
// the one still waiting.
const SENDABLE = ["DIAGNOSING", "IN_PROGRESS", "WAITING_FOR_APPROVAL"];

type Decision = "approval" | "rejection";

/**
 * Section C of the Work Order: every Quotation, the form for a new one, and the answer
 * a member of staff records for a Customer. The API checks every request; this only
 * shows what would be accepted.
 */
export function QuotationSection({
  order,
  path,
  onOrderChange,
}: {
  order: WorkOrderDetail;
  path: string;
  onOrderChange: (order: WorkOrderDetail) => void;
}) {
  const me = useMe();
  const quotations = useLoad<Quotation[]>(`${path}/quotations`, order.status);
  const [writing, setWriting] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  // One key for each answer being tried. Pressing again, or trying again after the
  // reply was lost, sends the same key, so the answer is given once (AC-06).
  const keys = useRef(new Map<string, string>());

  const atFrontDesk = me.user.role === "OWNER" || me.user.role === "RECEPTIONIST";
  const canSend = atFrontDesk && SENDABLE.includes(order.status);
  const waiting = order.status === "WAITING_FOR_APPROVAL";

  // An answer changes the Work Order's status and what is reserved, and a failed one
  // may mean it changed under us. Either way the page shows what is true now.
  async function refreshOrder() {
    try {
      onOrderChange(await api<WorkOrderDetail>("GET", path));
    } catch {
      // The page keeps what it has; the next action loads it again.
    }
  }

  async function answer(
    quotation: Quotation,
    decision: Decision,
    channel: DecisionChannel,
  ) {
    const attempt = `${quotation.id}:${decision}:${channel}`;
    if (decision === "approval" && !keys.current.has(attempt)) {
      keys.current.set(attempt, crypto.randomUUID());
    }
    setBusy(true);
    setProblem(undefined);
    try {
      quotations.setData(
        await api<Quotation[]>(
          "POST",
          `${path}/quotations/${quotation.id}/${decision}`,
          { channel },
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
              <span>{STATUS_TEXT[quotation.status]}</span>
              {quotation.expired && quotation.status === "SENT" && (
                <span className="font-medium text-red-600">หมดอายุแล้ว</span>
              )}
              <span>หมดอายุ {date(quotation.expiresOn)}</span>
              <span>ยอดรวม {toBaht(quotation.totalSatang)}</span>
            </div>
            <ul className="text-neutral-600 dark:text-neutral-400">
              {quotation.items.map((item) => (
                <li key={item.id}>
                  {item.description} × {item.quantity} @{" "}
                  {toBaht(item.unitPriceSatang)}
                </li>
              ))}
            </ul>
            {quotation.decision && (
              <p>
                {quotation.status === "REJECTED" ? "ปฏิเสธ" : "อนุมัติ"}โดย{" "}
                {quotation.decision.decidedBy} ทาง{" "}
                {CHANNEL_TEXT[quotation.decision.channel]}
                {quotation.decision.recordedBy &&
                  ` · บันทึกโดย ${quotation.decision.recordedBy}`}{" "}
                · {dateTime(quotation.decision.decidedAt)}
              </p>
            )}
            {/* Superseded, answered and expired ones have nothing left to reply (AC-17). */}
            {atFrontDesk &&
              waiting &&
              quotation.status === "SENT" &&
              !quotation.expired && (
                <AnswerForm
                  busy={busy}
                  recordedBy={me.user.displayName}
                  onAnswer={(decision, channel) =>
                    void answer(quotation, decision, channel)
                  }
                />
              )}
          </li>
        ))}
      </ul>

      {canSend &&
        (writing ? (
          <QuotationForm
            path={path}
            onClose={() => setWriting(false)}
            onSent={(sent) => {
              quotations.setData(sent);
              setWriting(false);
              void refreshOrder();
            }}
          />
        ) : (
          <div>
            <Button variant="secondary" onClick={() => setWriting(true)}>
              {waiting ? "ออก Quotation ฉบับใหม่" : "ออก Quotation"}
            </Button>
          </div>
        ))}

      <HeldParts
        path={path}
        quotations={list ?? []}
        // A new status or a new answer may have reserved or queued something.
        refreshOn={`${order.status}:${list?.map((one) => one.status).join()}`}
      />
    </Card>
  );
}

function AnswerForm({
  busy,
  recordedBy,
  onAnswer,
}: {
  busy: boolean;
  recordedBy: string;
  onAnswer: (decision: Decision, channel: DecisionChannel) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const pressed = (event.nativeEvent as SubmitEvent).submitter;
    const channel = String(new FormData(event.currentTarget).get("channel"));
    onAnswer(
      (pressed as HTMLButtonElement).value as Decision,
      channel as DecisionChannel,
    );
  }

  return (
    <form
      onSubmit={submit}
      aria-label="ตอบแทน Customer"
      className="flex flex-wrap items-end gap-3 pt-2"
    >
      <Field label="ช่องทางที่ลูกค้าตอบ">
        <Select name="channel" defaultValue="" required>
          <option value="" disabled>
            เลือกช่องทาง
          </option>
          <option value="PHONE">{CHANNEL_TEXT.PHONE}</option>
          <option value="WALK_IN">{CHANNEL_TEXT.WALK_IN}</option>
          <option value="OTHER">{CHANNEL_TEXT.OTHER}</option>
        </Select>
      </Field>
      <span className="pb-2 text-neutral-500">บันทึกโดย {recordedBy}</span>
      <Button type="submit" value="approval" disabled={busy}>
        บันทึกว่าอนุมัติ
      </Button>
      <Button type="submit" value="rejection" variant="danger" disabled={busy}>
        บันทึกว่าปฏิเสธ
      </Button>
    </form>
  );
}

/**
 * What an approved Quotation did to its Parts (AC-15, AC-16): held for the repair, or
 * queued as a Part Request. Reserved is what is still held, so an Issue lowers it.
 */
function HeldParts({
  path,
  quotations,
  refreshOn,
}: {
  path: string;
  quotations: Quotation[];
  refreshOn: string;
}) {
  const { data } = useLoad<WorkOrderParts>(`${path}/parts`, refreshOn);

  const approved = new Map<string, string>();
  for (const quotation of quotations) {
    if (quotation.status !== "APPROVED") continue;
    for (const item of quotation.items) {
      if (item.partId && !approved.has(item.partId)) {
        approved.set(item.partId, item.description);
      }
    }
  }
  if (!data || approved.size === 0) return null;

  const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
  return (
    <div className="space-y-1 text-sm">
      <h3 className="font-medium">อะไหล่ของงานนี้</h3>
      <ul aria-label="อะไหล่ของงานนี้">
        {[...approved].map(([partId, name]) => {
          const reserved = sum(
            data.reservations
              .filter((one) => one.part.id === partId)
              .map((one) => one.quantity - one.issuedQuantity - one.releasedQuantity),
          );
          const requested = sum(
            data.partRequests
              .filter((one) => one.part.id === partId && one.status === "QUEUED")
              .map((one) => one.quantity - one.allocatedQuantity),
          );
          return (
            <li key={partId}>
              {name}: Reserved {reserved}, Part Request {requested}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
