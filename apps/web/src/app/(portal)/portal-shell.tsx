"use client";

import type { Me } from "@repairflow/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button, ErrorNote } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useLoad } from "@/lib/use-load";
import {
  NotificationsLink,
  UnreadProvider,
} from "../(staff)/notifications/unread";

/**
 * What a Customer sees around the Portal: their own menu, apart from the staff's. The
 * API checks every request; this only sends staff back to their own pages.
 */
export function PortalShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data: me, error } = useLoad<Me>("/api/auth/me");
  const isStaff = me !== undefined && me.user.role !== "CUSTOMER";

  useEffect(() => {
    if (isStaff) router.replace("/work-orders");
  }, [isStaff, router]);

  if (error) {
    return (
      <main className="p-4">
        <ErrorNote>{errorMessage(error)}</ErrorNote>
      </main>
    );
  }
  if (!me || isStaff) return <main className="p-4">กำลังโหลด…</main>;

  async function logOut() {
    await api("POST", "/api/auth/logout").catch(() => {});
    // A full load, so nothing from this session stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/s/${me!.shop.slug}/login`);
  }

  return (
    <UnreadProvider>
      <header className="flex flex-wrap items-center gap-4 border-b border-neutral-200 px-4 py-2 dark:border-neutral-800">
        <strong>{me.shop.name}</strong>
        <nav className="flex gap-3 text-sm">
          <Link href="/portal">งานซ่อมของฉัน</Link>
          <NotificationsLink href="/portal/notifications" />
        </nav>
        <span className="ml-auto text-sm text-neutral-500">
          {me.user.displayName}
        </span>
        <Button variant="secondary" onClick={logOut}>
          ออกจากระบบ
        </Button>
      </header>
      <main className="mx-auto w-full max-w-3xl space-y-4 p-4">{children}</main>
    </UnreadProvider>
  );
}
