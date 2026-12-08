"use client";

import type { Part, StockLevels } from "@repairflow/contracts";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ErrorNote, Field, Input } from "@/components/ui";
import { ApiFailure, errorMessage } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import { useMe } from "../staff-shell";
import { PartForm } from "./part-form";

const LEVELS: [keyof StockLevels, string][] = [
  ["available", "Available"],
  ["reserved", "Reserved"],
  ["quarantine", "Quarantine"],
  ["defective", "Defective"],
  ["atVendor", "At Vendor"],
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
  const [editing, setEditing] = useState<Part | "new">();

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
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Parts</h1>
        {isOwner && <Button onClick={() => setEditing("new")}>+ Part</Button>}
      </div>

      {editing && (
        <PartForm
          // A new form for each Part, so no typed value carries over.
          key={editing === "new" ? "new" : editing.id}
          part={editing === "new" ? undefined : editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            reload();
          }}
        />
      )}

      <form key={q} onSubmit={search} className="flex items-end gap-3">
        <Field label="ค้นหา">
          <Input name="q" defaultValue={q} maxLength={100} />
        </Field>
        <Button type="submit" variant="secondary">
          ค้นหา
        </Button>
      </form>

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
                    <td className="p-2 text-right">
                      <Button
                        variant="secondary"
                        aria-label={`แก้ไข ${part.name}`}
                        onClick={() => setEditing(part)}
                      >
                        แก้ไข
                      </Button>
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
