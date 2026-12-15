"use client";

import type { Part, StockLevels } from "@repairflow/contracts";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { ApiFailure, errorMessage } from "@/lib/api";
import { BUCKET_LABELS } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { useMe } from "../staff-shell";
import { PartForm } from "./part-form";
import { ReceiptForm } from "./receipt-form";
import {
  StockActionForm,
  StockActionsMenu,
  type StockActionType,
} from "./stock-action-form";

const LEVELS: [keyof StockLevels, string][] = [
  ["available", BUCKET_LABELS.AVAILABLE],
  ["reserved", BUCKET_LABELS.RESERVED],
  ["quarantine", BUCKET_LABELS.QUARANTINE],
  ["defective", BUCKET_LABELS.DEFECTIVE],
  ["atVendor", BUCKET_LABELS.AT_VENDOR],
];

export function PartStock() {
  const router = useRouter();
  // The API refuses what a role may not do. This only hides what would be refused.
  const isOwner = useMe().user.role === "OWNER";
  // The search lives in the URL, so going back keeps it.
  const q = useSearchParams().get("q") ?? "";
  const { data, error, reload } = useLoad<Part[]>(
    `/api/parts?${new URLSearchParams(q ? { q } : {})}`,
  );
  const [open, setOpen] = useState<
    Part | "new" | "receipt" | { part: Part; action: StockActionType }
  >();

  const close = () => setOpen(undefined);
  const saved = () => {
    close();
    reload();
  };

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = String(new FormData(event.currentTarget).get("q"));
    router.push(
      term ? `/parts?${new URLSearchParams({ q: term })}` : "/parts",
    );
  }

  // A Customer who opens the address is shown only that they may not.
  if (error instanceof ApiFailure && error.status === 403) {
    return <ErrorNote>{error.message}</ErrorNote>;
  }

  return (
    <>
      {open === "receipt" && <ReceiptForm onClose={close} onSaved={saved} />}
      {typeof open === "object" && "action" in open && (
        <StockActionForm
          key={`${open.part.id} ${open.action}`}
          part={open.part}
          type={open.action}
          onClose={close}
          onSaved={saved}
        />
      )}
      {(open === "new" || (typeof open === "object" && "id" in open)) && (
        <PartForm
          // A new form for each Part, so no typed value carries over.
          key={open === "new" ? "new" : open.id}
          part={open === "new" ? undefined : open}
          onClose={close}
          onSaved={saved}
        />
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form key={q} onSubmit={search} className="flex items-end gap-3">
          <Field label="ค้นหา">
            <Input name="q" defaultValue={q} maxLength={100} />
          </Field>
          <Button type="submit" variant="secondary">
            ค้นหา
          </Button>
        </form>
        {isOwner && (
          <div className="flex gap-3">
            <Button onClick={() => setOpen("new")}>+ Part</Button>
            <Button onClick={() => setOpen("receipt")}>RECEIPT</Button>
          </div>
        )}
      </div>

      <ErrorNote>{error ? errorMessage(error) : null}</ErrorNote>

      {data && data.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800">
                <th className="p-2">Part</th>
                {LEVELS.map(([level, heading]) => (
                  <th key={level} className="p-2 text-right whitespace-nowrap">
                    {heading}
                  </th>
                ))}
                {isOwner && <th className="p-2" />}
              </tr>
            </thead>
            <tbody>
              {data.map((part) => (
                <tr
                  key={part.id}
                  className="border-b border-neutral-100 dark:border-neutral-900"
                >
                  <td className="p-2">{part.name}</td>
                  {LEVELS.map(([level]) => (
                    <td key={level} className="p-2 text-right tabular-nums">
                      {part.stock[level]}
                    </td>
                  ))}
                  {isOwner && (
                    <td className="p-2">
                      <div className="flex items-start justify-end gap-2">
                        <Button
                          variant="secondary"
                          className="whitespace-nowrap"
                          aria-label={`แก้ไข ${part.name}`}
                          onClick={() => setOpen(part)}
                        >
                          แก้ไข
                        </Button>
                        <StockActionsMenu
                          part={part}
                          onPick={(action) => setOpen({ part, action })}
                        />
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data?.length === 0 && (
        <p className="text-sm text-neutral-500">
          {q ? "ไม่พบ Part" : "ยังไม่มี Part"}
        </p>
      )}
    </>
  );
}
