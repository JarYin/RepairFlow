"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMe } from "../staff-shell";
import { PartQueue } from "./part-queue";
import { PartStock } from "./part-stock";
import { StockMovements } from "./stock-movements";

const TABS = [
  { tab: null, href: "/parts", label: "Stock" },
  { tab: "queue", href: "/parts?tab=queue", label: "Part Request queue" },
  { tab: "movements", href: "/parts?tab=movements", label: "Stock Movements" },
];

export function Parts() {
  // The API refuses what a role may not do. This only hides what would be refused.
  const isOwner = useMe().user.role === "OWNER";
  const tab = useSearchParams().get("tab");
  const current = isOwner && TABS.some((one) => one.tab === tab) ? tab : null;

  return (
    <>
      <h1 className="text-2xl font-semibold">Parts</h1>
      {isOwner && (
        <nav className="flex gap-4 border-b border-neutral-200 text-sm dark:border-neutral-800">
          {TABS.map((one) => (
            <Link
              key={one.label}
              href={one.href}
              aria-current={one.tab === current ? "page" : undefined}
              className="border-b-2 border-transparent py-2 aria-[current=page]:border-blue-600 aria-[current=page]:font-medium"
            >
              {one.label}
            </Link>
          ))}
        </nav>
      )}
      {current === "queue" && <PartQueue />}
      {current === "movements" && <StockMovements />}
      {current === null && <PartStock />}
    </>
  );
}
