"use client";

import {
  MAX_MOVEMENT_QUANTITY,
  type Part,
  type StockActionRequest,
} from "@repairflow/contracts";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Field, Input, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { BUCKET_LABELS } from "@/lib/labels";

export type StockActionType = StockActionRequest["type"];

/** The entries of the Actions menu, in the order of the wireframe. */
export const STOCK_ACTIONS: Record<StockActionType, string> = {
  MARK_DEFECTIVE: "ของเสียในคลัง",
  INSPECT_PASS: "ตรวจผ่าน",
  INSPECT_FAIL: "ตรวจไม่ผ่าน",
  VENDOR_SEND: "ส่งผู้ขาย",
  VENDOR_RESOLVE: "รับผลจากผู้ขาย",
  SCRAP: "ตัดทิ้ง",
  COUNT_ADJUST: "ปรับยอดจากการนับ",
};

/** One of the Actions on one Part. Only the Owner is given this. */
export function StockActionForm({
  part,
  type,
  onSaved,
  onClose,
}: {
  part: Part;
  type: StockActionType;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // The fields are named as the contract names them.
    const form = new FormData(event.currentTarget);
    const body = {
      ...Object.fromEntries(form),
      type,
      quantity: Number(form.get("quantity")),
    };
    setProblem(undefined);
    setSaving(true);
    try {
      await api("POST", `/api/parts/${part.id}/movements`, body);
      onSaved();
    } catch (failure) {
      setProblem(errorMessage(failure));
      setSaving(false);
    }
  }

  return (
    <Card title={`${type} ${STOCK_ACTIONS[type]}: ${part.name}`}>
      <ErrorNote>{problem}</ErrorNote>
      <form onSubmit={save} className="grid items-end gap-3 sm:grid-cols-4">
        <Field label="จำนวน">
          <Input
            // The Actions menu may be far down the list from this form.
            autoFocus
            type="number"
            name="quantity"
            inputMode="numeric"
            min={1}
            max={MAX_MOVEMENT_QUANTITY}
            step={1}
            required
          />
        </Field>
        {type === "MARK_DEFECTIVE" && (
          <Field label="สาเหตุที่เสีย">
            <Select name="defectReason" defaultValue="" required>
              <option value="" disabled>
                เลือกสาเหตุ
              </option>
              <option value="STORE_DAMAGE">Store Damage (เสียในคลัง)</option>
              <option value="DOA">DOA (เสียตั้งแต่รับจากผู้ขาย)</option>
            </Select>
          </Field>
        )}
        {type === "VENDOR_SEND" && (
          <Field label="ส่งไปเพื่อ">
            <Select name="vendorAction" defaultValue="" required>
              <option value="" disabled>
                คืนหรือซ่อม
              </option>
              <option value="RETURN">RETURN (คืน)</option>
              <option value="REPAIR">REPAIR (ส่งซ่อม)</option>
            </Select>
          </Field>
        )}
        {type === "VENDOR_RESOLVE" && (
          <Field label="ผลจากผู้ขาย">
            <Select name="vendorAction" defaultValue="" required>
              <option value="" disabled>
                เลือกผล
              </option>
              <option value="REPLACED">REPLACED (ได้ของแทน)</option>
              <option value="REPAIRED">REPAIRED (ซ่อมกลับมา)</option>
              <option value="CREDIT">CREDIT (ได้เครดิต ไม่มีของกลับ)</option>
            </Select>
          </Field>
        )}
        {type === "SCRAP" && (
          <Field label="ตัดจากยอด">
            <Select name="from" defaultValue="" required>
              <option value="" disabled>
                เลือกยอด
              </option>
              <option value="QUARANTINE">{BUCKET_LABELS.QUARANTINE}</option>
              <option value="DEFECTIVE">{BUCKET_LABELS.DEFECTIVE}</option>
            </Select>
          </Field>
        )}
        {type === "COUNT_ADJUST" && (
          <Field label="ปรับยอด Available">
            <Select name="direction" defaultValue="" required>
              <option value="" disabled>
                เพิ่มหรือลด
              </option>
              <option value="INCREASE">เพิ่ม</option>
              <option value="DECREASE">ลด</option>
            </Select>
          </Field>
        )}
        {(type === "SCRAP" || type === "COUNT_ADJUST") && (
          <Field label="เหตุผล">
            <Input name="reason" maxLength={500} required />
          </Field>
        )}
        {/* There is no Vendor table, so who and which claim go in the reason. */}
        {(type === "VENDOR_SEND" || type === "VENDOR_RESOLVE") && (
          <Field label="ผู้ขายหรือเลขอ้างอิง">
            <Input name="reason" maxLength={500} required />
          </Field>
        )}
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

/**
 * Opens in the row itself: a floating list would be cut off by the table's
 * scrolling box.
 */
export function StockActionsMenu({
  part,
  onPick,
}: {
  part: Part;
  onPick: (type: StockActionType) => void;
}) {
  return (
    // One name for every row, so only one menu is open at a time.
    <details name="stock-actions" className="text-right">
      <summary
        aria-label={`Actions ${part.name}`}
        className="cursor-pointer list-none rounded-md border border-neutral-300 px-3 py-2 text-sm font-medium whitespace-nowrap hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-neutral-700 dark:hover:bg-neutral-800"
      >
        Actions ▾
      </summary>
      <ul className="mt-1 space-y-1">
        {Object.entries(STOCK_ACTIONS).map(([type, label]) => (
          <li key={type}>
            <button
              type="button"
              className="w-full rounded-md px-3 py-1 text-right text-sm whitespace-nowrap hover:bg-neutral-100 focus-visible:ring-2 focus-visible:ring-blue-600 dark:hover:bg-neutral-800"
              onClick={(event) => {
                event.currentTarget.closest("details")!.open = false;
                onPick(type as StockActionType);
              }}
            >
              {type} <span className="text-neutral-500">{label}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
