"use client";

import {
  MAX_MOVEMENT_QUANTITY,
  MAX_QUOTATION_ITEMS,
  type Part,
  type Quotation,
  type SendQuotationRequest,
} from "@repairflow/contracts";
import { useState, type FormEvent } from "react";
import { Button, ErrorNote, Field, Input, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { toBaht, toSatang } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";

interface Row {
  key: number;
  partId: string;
  quantity: string;
  price: string;
}

const LABOR_DESCRIPTION = "ค่าแรง";

const today = () => {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 10);
};

/**
 * A new Quotation. It is sent the moment it is saved, and what is sent is never edited:
 * a change is another Quotation that replaces it (AC-12).
 */
export function QuotationForm({
  path,
  onSent,
  onClose,
}: {
  path: string;
  onSent: (quotations: Quotation[]) => void;
  onClose: () => void;
}) {
  const parts = useLoad<Part[]>("/api/parts");
  const [rows, setRows] = useState<Row[]>([
    { key: 0, partId: "", quantity: "1", price: "" },
  ]);
  const [nextKey, setNextKey] = useState(1);
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);

  const change = (key: number, patch: Partial<Row>) =>
    setRows((all) =>
      all.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );

  // The price starts from the Part's own, and stays the Customer's price once edited.
  function pick(key: number, partId: string) {
    const part = parts.data?.find((one) => one.id === partId);
    change(key, {
      partId,
      price: part ? toBaht(part.unitPriceSatang) : "",
    });
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const labor = String(form.get("labor") ?? "").trim();
    const items: SendQuotationRequest["items"] = [];
    if (labor && toSatang(labor) > 0) {
      items.push({
        kind: "LABOR",
        description: LABOR_DESCRIPTION,
        quantity: 1,
        unitPriceSatang: toSatang(labor),
      });
    }
    for (const row of rows) {
      if (!row.partId) continue;
      items.push({
        kind: "PART",
        partId: row.partId,
        quantity: Number(row.quantity),
        ...(row.price ? { unitPriceSatang: toSatang(row.price) } : {}),
      });
    }
    if (items.length === 0) {
      setProblem("ใส่ค่าแรงหรือเลือก Part อย่างน้อย 1 รายการ");
      return;
    }

    setProblem(undefined);
    setSaving(true);
    try {
      const body: SendQuotationRequest = {
        items,
        expiresOn: String(form.get("expiresOn")),
      };
      onSent(await api<Quotation[]>("POST", `${path}/quotations`, body));
    } catch (failure) {
      setProblem(errorMessage(failure));
      setSaving(false);
    }
  }

  return (
    <form onSubmit={send} className="space-y-3 rounded-md border border-neutral-200 p-3 dark:border-neutral-800">
      <ErrorNote>{problem}</ErrorNote>
      {parts.error != null && <ErrorNote>{errorMessage(parts.error)}</ErrorNote>}
      <Field label="ค่าแรง (บาท)">
        <Input
          name="labor"
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
        />
      </Field>
      {rows.map((row, index) => (
        <div
          key={row.key}
          className="grid items-end gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]"
        >
          <Field label={`Part ${index + 1}`}>
            <Select
              value={row.partId}
              onChange={(event) => pick(row.key, event.target.value)}
            >
              <option value="">ไม่เลือก</option>
              {parts.data?.map((part) => (
                <option key={part.id} value={part.id}>
                  {part.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={`จำนวน (แถว ${index + 1})`}>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_MOVEMENT_QUANTITY}
              step={1}
              value={row.quantity}
              onChange={(event) =>
                change(row.key, { quantity: event.target.value })
              }
            />
          </Field>
          <Field label={`ราคา (แถว ${index + 1})`}>
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={row.price}
              onChange={(event) =>
                change(row.key, { price: event.target.value })
              }
            />
          </Field>
          {rows.length > 1 && (
            <Button
              variant="secondary"
              aria-label={`ลบแถว ${index + 1}`}
              onClick={() =>
                setRows((all) => all.filter((one) => one.key !== row.key))
              }
            >
              ลบ
            </Button>
          )}
        </div>
      ))}
      <div className="flex flex-wrap items-end gap-3">
        <Button
          variant="secondary"
          disabled={rows.length >= MAX_QUOTATION_ITEMS - 1}
          onClick={() => {
            setRows((all) => [
              ...all,
              { key: nextKey, partId: "", quantity: "1", price: "" },
            ]);
            setNextKey(nextKey + 1);
          }}
        >
          + เพิ่มแถว
        </Button>
        <Field label="วันหมดอายุ">
          <Input name="expiresOn" type="date" min={today()} required />
        </Field>
        <Button type="submit" disabled={saving}>
          ส่ง Quotation
        </Button>
        <Button variant="secondary" onClick={onClose}>
          ปิดฟอร์ม
        </Button>
      </div>
    </form>
  );
}
