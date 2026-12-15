"use client";

import {
  MAX_MOVEMENT_QUANTITY,
  satangSchema,
  type Part,
  type ReceiveStockRequest,
} from "@repairflow/contracts";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Field, Input, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { BUCKET_LABELS, toBaht, toSatang } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";

/** RECEIPT: stock coming in from outside the Shop. Only the Owner is given this. */
export function ReceiptForm({
  onSaved,
  onClose,
}: {
  onSaved: () => void;
  onClose: () => void;
}) {
  // Every Part, not only those the page's search is showing.
  const parts = useLoad<Part[]>("/api/parts");
  const [partId, setPartId] = useState("");
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);
  // One for this filling of the form. Pressing save again, such as after a lost
  // answer, then cannot receive the stock a second time.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const cost = parts.data?.find((part) => part.id === partId)?.unitCostSatang;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body: ReceiveStockRequest = {
      quantity: Number(form.get("quantity")),
      to: form.get("to") as ReceiveStockRequest["to"],
      unitCostSatang: toSatang(String(form.get("unitCost"))),
    };
    setProblem(undefined);
    setSaving(true);
    try {
      await api("POST", `/api/parts/${partId}/receipts`, body, {
        idempotencyKey,
      });
      onSaved();
    } catch (failure) {
      setProblem(errorMessage(failure));
      setSaving(false);
    }
  }

  return (
    <Card title="RECEIPT รับอะไหล่เข้า">
      <ErrorNote>
        {problem ?? (parts.error ? errorMessage(parts.error) : null)}
      </ErrorNote>
      <form onSubmit={save} className="grid items-end gap-3 sm:grid-cols-4">
        <Field label="Part">
          <Select
            value={partId}
            onChange={(event) => setPartId(event.target.value)}
            required
          >
            <option value="">เลือก Part</option>
            {parts.data?.map((part) => (
              <option key={part.id} value={part.id}>
                {part.name}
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
            max={MAX_MOVEMENT_QUANTITY}
            step={1}
            required
          />
        </Field>
        <Field label="เข้ายอด" hint="เลือก Quarantine ถ้าต้องตรวจก่อนใช้">
          <Select name="to" defaultValue="AVAILABLE">
            <option value="AVAILABLE">{BUCKET_LABELS.AVAILABLE}</option>
            <option value="QUARANTINE">{BUCKET_LABELS.QUARANTINE}</option>
          </Select>
        </Field>
        <Field label="ต้นทุนต่อชิ้น (บาท)" hint="แทนที่ต้นทุนปัจจุบันของ Part">
          <Input
            // Remounted for another Part, which shows that Part's current cost.
            key={partId}
            type="number"
            name="unitCost"
            inputMode="decimal"
            min={0}
            max={toBaht(satangSchema.maxValue!)}
            step={0.01}
            defaultValue={cost === undefined ? undefined : toBaht(cost)}
            required
          />
        </Field>
        <div className="flex gap-3">
          <Button type="submit" disabled={saving}>
            บันทึก
          </Button>
          <Button variant="secondary" onClick={onClose}>
            ยกเลิก
          </Button>
        </div>
      </form>
    </Card>
  );
}
