"use client";

import type { Me } from "@repairflow/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { Button, ErrorNote } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { ROLE_LABELS } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { NotificationsLink, UnreadProvider } from "./notifications/unread";

const MeContext = createContext<Me | null>(null);

/** The signed-in User. The API checks every request; this only shapes the page. */
export const useMe = () => useContext(MeContext)!;

export function StaffShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data: me, error } = useLoad<Me>("/api/auth/me");
  const isCustomer = me?.user.role === "CUSTOMER";

  // A Customer has their own pages, and none of these are theirs.
  useEffect(() => {
    if (isCustomer) router.replace("/portal");
  }, [isCustomer, router]);

  if (error) {
    return (
      <main className="p-4">
        <ErrorNote>{errorMessage(error)}</ErrorNote>
      </main>
    );
  }
  if (!me || isCustomer) return <main className="p-4">กำลังโหลด…</main>;

  async function logOut() {
    await api("POST", "/api/auth/logout").catch(() => {});
    // A full load, so nothing from this session stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/s/${me!.shop.slug}/login`);
  }

  return (
    <MeContext.Provider value={me}>
      <UnreadProvider>
        <header className="flex flex-wrap items-center gap-4 border-b border-neutral-200 px-4 py-2 dark:border-neutral-800">
          <strong>{me.shop.name}</strong>
          <nav className="flex gap-3 text-sm">
            <Link href="/work-orders">Work Orders</Link>
            <Link href="/parts">Parts</Link>
            {me.user.role === "OWNER" && <Link href="/users">พนักงาน</Link>}
            <NotificationsLink />
          </nav>
          <span className="ml-auto text-sm text-neutral-500">
            {me.user.displayName} · {ROLE_LABELS[me.user.role]}
          </span>
          <Button variant="secondary" onClick={logOut}>
            ออกจากระบบ
          </Button>
        </header>
        <main className="mx-auto w-full max-w-5xl space-y-4 p-4">{children}</main>
      </UnreadProvider>
    </MeContext.Provider>
  );
}
