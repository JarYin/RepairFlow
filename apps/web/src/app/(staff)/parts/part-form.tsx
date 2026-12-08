"use client";

import {
  satangSchema,
  type Part,
  type UpdatePartRequest,
} from "@repairflow/contracts";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { toBaht, toSatang } from "@/lib/labels";

const money = {
  type: "number",
  inputMode: "decimal",
  min: 0,
  max: toBaht(satangSchema.maxValue!),
  step: 0.01,
  required: true,
} as const;

// A change sends only what was edited. A cost written since the form opened, as a
// RECEIPT will, is not put back to the old one.
const edited = (part: Part, typed: UpdatePartRequest): UpdatePartRequest =>
  Object.fromEntries(
    Object.entries(typed).filter(
      ([key, value]) => value !== part[key as keyof UpdatePartRequest],
    ),
  );

/** Adds a Part, or changes `part`. Only the Owner is given this. */
export function PartForm({
  part,
  onSaved,
  onClose,
}: {
  part?: Part;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [problem, setProblem] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = {
      name: String(form.get("name")).trim(),
      unitCostSatang: toSatang(String(form.get("unitCost"))),
      unitPriceSatang: toSatang(String(form.get("unitPrice"))),
    };
    setProblem(undefined);
    setSaving(true);
    try {
      await (part
        ? api("PATCH", `/api/parts/${part.id}`, edited(part, body))
        : api("POST", "/api/parts", body));
      onSaved();
    } catch (failure) {
      setProblem(errorMessage(failure));
      setSaving(false);
    }
  }

  return (
    <Card title={part ? `แก้ไข ${part.name}` : "เพิ่ม Part"}>
      <ErrorNote>{problem}</ErrorNote>
      <form onSubmit={save} className="grid items-end gap-3 sm:grid-cols-3">
        <Field label="ชื่อ Part" hint="ของ refurbished ให้แยกเป็นคนละ Part">
          <Input
            name="name"
            defaultValue={part?.name}
            maxLength={100}
            required
          />
        </Field>
        <Field label="ต้นทุนต่อชิ้น (บาท)">
          <Input
            {...money}
            name="unitCost"
            defaultValue={
              part?.unitCostSatang === undefined
                ? undefined
                : toBaht(part.unitCostSatang)
            }
          />
        </Field>
        <Field label="ราคาขาย (บาท)">
          <Input
            {...money}
            name="unitPrice"
            defaultValue={part && toBaht(part.unitPriceSatang)}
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
