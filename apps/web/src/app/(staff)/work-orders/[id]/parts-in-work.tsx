"use client";

import type {
  IssuePartsRequest,
  MarkPartsDefectiveRequest,
  WorkOrderDetail,
  WorkOrderParts,
  WorkOrderReservation,
  WorkOrderStatus,
} from "@repairflow/contracts";
import { useRef, useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Field, Input, Select } from "@/components/ui";
import { api, ApiFailure, errorMessage } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { useMe } from "../../staff-shell";

// What the API accepts, so a button is not shown for what it would refuse.
const ISSUE_STATUSES: WorkOrderStatus[] = ["IN_PROGRESS"];
const TAKE_BACK_STATUSES: WorkOrderStatus[] = [
  "IN_PROGRESS",
  "WAITING_FOR_PARTS",
  "CANCELLED",
];

const HEADINGS = ["Part", "ต้องการ", "Reserved", "Part Request", "Issued"];

/** Still reserved, to be issued. */
const toIssue = (one: WorkOrderReservation) =>
  Math.max(0, one.quantity - one.issuedQuantity - one.releasedQuantity);

/** Issued, and not given back since. */
const outWith = (one: WorkOrderReservation) =>
  one.issuedQuantity - one.returnedQuantity;

interface Row {
  partId: string;
  name: string;
  reservations: WorkOrderReservation[];
  /** Reserved or queued, less what has been released or given back. */
  needed: number;
  reserved: number;
  queued: number;
  issued: number;
}

function rowsOf({ reservations, partRequests }: WorkOrderParts): Row[] {
  const rows = new Map<string, Row>();
  const rowFor = (part: { id: string; name: string }) => {
    if (!rows.has(part.id)) {
      rows.set(part.id, {
        partId: part.id,
        name: part.name,
        reservations: [],
        needed: 0,
        reserved: 0,
        queued: 0,
        issued: 0,
      });
    }
    return rows.get(part.id)!;
  };
  for (const one of reservations) {
    const row = rowFor(one.part);
    row.reservations.push(one);
    row.needed += one.quantity - one.releasedQuantity - one.returnedQuantity;
    row.reserved += toIssue(one);
    row.issued += outWith(one);
  }
  for (const request of partRequests) {
    const row = rowFor(request.part);
    if (request.status !== "QUEUED") continue;
    const waiting = request.quantity - request.allocatedQuantity;
    row.needed += waiting;
    row.queued += waiting;
  }
  return [...rows.values()].sort((a, b) =>
    a.name.localeCompare(b.name, "th", { sensitivity: "base" }),
  );
}

type Form = "return" | "defect";

/**
 * The Parts of one Work Order (D): what it needs, has reserved, waits for and has
 * issued, with Issue, returning unused ones and reporting broken ones for those who
 * may. The API checks every request. This only shapes the page.
 */
export function PartsInWork({ order }: { order: WorkOrderDetail }) {
  const me = useMe().user;
  const path = `/api/work-orders/${order.id}/parts`;
  // A status change elsewhere on the page moves what may be done here.
  const { data, error, reload, setData } = useLoad<WorkOrderParts>(
    path,
    order.status,
  );
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);
  // The quantity to issue of each Part that is ticked.
  const [ticked, setTicked] = useState<Record<string, string>>({});
  const [form, setForm] = useState<Form | null>(null);
  // The key of the Issue last sent. Pressing again for the same lines, such as after
  // a lost answer, sends it again, so the stock is not issued twice.
  const attempt = useRef<{ lines: string; key: string }>(null);

  const mine =
    me.role === "OWNER" ||
    (me.role === "TECHNICIAN" && order.technician?.id === me.id);
  const canIssue = mine && ISSUE_STATUSES.includes(order.status);
  const canTakeBack = mine && TAKE_BACK_STATUSES.includes(order.status);

  const rows = data ? rowsOf(data) : [];
  const takeBackable = rows.flatMap((row) =>
    row.reservations
      .filter((one) => outWith(one) > 0)
      .map((one) => ({ reservation: one, name: row.name })),
  );

  // `retryable`: sending it again is safe, because it carries an Idempotency-Key.
  async function run(
    work: () => Promise<WorkOrderParts>,
    { retryable = false } = {},
  ) {
    setBusy(true);
    setProblem(undefined);
    try {
      setData(await work());
      return true;
    } catch (failure) {
      setProblem(errorMessage(failure));
      // A lost answer does not say whether it was done. Without a key, sending it
      // again could do it twice, so show what stands now.
      if (!retryable && !(failure instanceof ApiFailure)) reload();
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function issue() {
    const lines: IssuePartsRequest["lines"] = [];
    for (const row of rows) {
      const text = ticked[row.partId];
      if (text === undefined) continue;
      let left = Number(text);
      if (!Number.isInteger(left) || left < 1 || left > row.reserved) {
        setProblem(`${row.name}: จำนวนต้องเป็นจำนวนเต็ม 1 ถึง ${row.reserved}`);
        return;
      }
      // One Part can be reserved in several pieces, which are issued in turn.
      for (const one of row.reservations) {
        const quantity = Math.min(left, toIssue(one));
        if (quantity > 0) lines.push({ reservationId: one.id, quantity });
        left -= quantity;
      }
    }
    if (lines.length === 0) {
      setProblem("เลือก Part ที่จะ Issue อย่างน้อยหนึ่งรายการ");
      return;
    }
    const signature = JSON.stringify(lines);
    if (attempt.current?.lines !== signature) {
      attempt.current = { lines: signature, key: crypto.randomUUID() };
    }
    const { key } = attempt.current;
    const done = await run(
      () =>
        api<WorkOrderParts>(
          "POST",
          `${path}/issues`,
          { lines },
          { idempotencyKey: key },
        ),
      { retryable: true },
    );
    if (done) {
      attempt.current = null;
      setTicked({});
    }
  }

  async function takeBack(
    event: FormEvent<HTMLFormElement>,
    kind: Form,
  ) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const reservationId = String(fields.get("reservationId"));
    const quantity = Number(fields.get("quantity"));
    const done =
      kind === "return"
        ? await run(() =>
            api<WorkOrderParts>("POST", `${path}/returns`, {
              reservationId,
              quantity,
            }),
          )
        : await run(() => {
            const body: MarkPartsDefectiveRequest = {
              reservationId,
              quantity,
              reason: String(
                fields.get("reason"),
              ) as MarkPartsDefectiveRequest["reason"],
              note: String(fields.get("note")),
              needsReplacement: fields.get("needsReplacement") === "on",
            };
            return api<WorkOrderParts>("POST", `${path}/defects`, body);
          });
    if (done) setForm(null);
  }

  return (
    <Card title="Parts ของงาน">
      <ErrorNote>{problem ?? (error ? errorMessage(error) : null)}</ErrorNote>

      {data && rows.length === 0 && (
        <p className="text-sm text-neutral-500">ยังไม่มี Part ในงานนี้</p>
      )}
      {rows.length > 0 && (
        <div className="overflow-x-auto">
          <table aria-label="Parts ของงาน" className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800">
                {HEADINGS.map((heading) => (
                  <th key={heading} className="p-2 whitespace-nowrap">
                    {heading}
                  </th>
                ))}
                {canIssue && <th className="p-2 whitespace-nowrap">Issue</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const text = ticked[row.partId];
                return (
                  <tr
                    key={row.partId}
                    className="border-b border-neutral-100 dark:border-neutral-900"
                  >
                    <td className="p-2">{row.name}</td>
                    <td className="p-2 tabular-nums">{row.needed}</td>
                    <td className="p-2 tabular-nums">{row.reserved}</td>
                    <td className="p-2 tabular-nums">{row.queued}</td>
                    <td className="p-2 tabular-nums">{row.issued}</td>
                    {canIssue && (
                      <td className="p-2">
                        {row.reserved > 0 && (
                          <div className="flex items-center gap-2">
                            <input
                              type="checkbox"
                              aria-label={`เลือก ${row.name}`}
                              checked={text !== undefined}
                              disabled={busy}
                              onChange={(event) =>
                                setTicked((now) => {
                                  const next = { ...now };
                                  if (event.target.checked) {
                                    next[row.partId] = String(row.reserved);
                                  } else {
                                    delete next[row.partId];
                                  }
                                  return next;
                                })
                              }
                            />
                            {text !== undefined && (
                              <div className="w-24">
                                <Input
                                  type="number"
                                  aria-label={`จำนวน Issue ${row.name}`}
                                  min={1}
                                  max={row.reserved}
                                  step={1}
                                  value={text}
                                  disabled={busy}
                                  onChange={(event) =>
                                    setTicked((now) => ({
                                      ...now,
                                      [row.partId]: event.target.value,
                                    }))
                                  }
                                />
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {(canIssue || (canTakeBack && takeBackable.length > 0)) && (
        <div className="flex flex-wrap gap-2">
          {canIssue && (
            <Button
              disabled={busy || Object.keys(ticked).length === 0}
              onClick={() => void issue()}
            >
              Issue ที่เลือก
            </Button>
          )}
          {canTakeBack && takeBackable.length > 0 && (
            <>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setForm("return")}
              >
                คืนของที่ไม่ใช้
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setForm("defect")}
              >
                แจ้งอะไหล่เสีย
              </Button>
            </>
          )}
        </div>
      )}

      {canTakeBack && form && takeBackable.length > 0 && (
        <TakeBackForm
          // Another form starts empty.
          key={form}
          kind={form}
          options={takeBackable}
          // A cancelled Work Order is not given a replacement.
          mayReplace={order.status !== "CANCELLED"}
          busy={busy}
          onSubmit={(event) => void takeBack(event, form)}
          onClose={() => setForm(null)}
        />
      )}
    </Card>
  );
}

function TakeBackForm({
  kind,
  options,
  mayReplace,
  busy,
  onSubmit,
  onClose,
}: {
  kind: Form;
  options: { reservation: WorkOrderReservation; name: string }[];
  mayReplace: boolean;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState(options[0].reservation.id);
  const out = outWith(
    (options.find((one) => one.reservation.id === chosen) ?? options[0])
      .reservation,
  );
  return (
    <form
      onSubmit={onSubmit}
      aria-label={kind === "return" ? "คืนของที่ไม่ใช้" : "แจ้งอะไหล่เสีย"}
      className="grid items-end gap-3 sm:grid-cols-3"
    >
      <Field label="Part ที่เบิกแล้ว">
        <Select
          name="reservationId"
          value={chosen}
          onChange={(event) => setChosen(event.target.value)}
        >
          {options.map(({ reservation, name }) => (
            <option key={reservation.id} value={reservation.id}>
              {name} (ออกอยู่ {outWith(reservation)})
            </option>
          ))}
        </Select>
      </Field>
      <Field label="จำนวน">
        <Input
          type="number"
          name="quantity"
          inputMode="numeric"
          min={1}
          max={out}
          step={1}
          defaultValue={1}
          required
        />
      </Field>
      {kind === "defect" && (
        <>
          <Field label="สาเหตุ">
            <Select name="reason" defaultValue="REPAIR_DAMAGE">
              <option value="REPAIR_DAMAGE">REPAIR_DAMAGE เสียระหว่างซ่อม</option>
              <option value="DOA">DOA เสียตั้งแต่ได้มา</option>
            </Select>
          </Field>
          <Field label="หมายเหตุ">
            <Input name="note" maxLength={500} required />
          </Field>
          {mayReplace && (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="needsReplacement" />
              ต้องการชิ้นทดแทน
            </label>
          )}
        </>
      )}
      <div className="flex gap-3">
        <Button type="submit" disabled={busy}>
          {kind === "return" ? "คืนของ" : "บันทึกอะไหล่เสีย"}
        </Button>
        <Button variant="secondary" onClick={onClose}>
          ปิด
        </Button>
      </div>
    </form>
  );
}
