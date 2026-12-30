"use client";

import type { Me } from "@repairflow/contracts";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button } from "@/components/ui";
import { homePath, loginPath, logOut } from "@/lib/session";
import { useLoad } from "@/lib/use-load";

/** All that staff and Customers of a Suspended Shop see: the message and a way out. */
export function SuspendedNotice() {
  const router = useRouter();
  // Answered only once the Shop is open again, so reloading this page then carries on.
  const { data: me } = useLoad<Me>("/api/auth/me");

  useEffect(() => {
    if (me) router.replace(homePath(me.user.role));
  }, [me, router]);

  return (
    <>
      <header className="border-b border-neutral-200 px-4 py-2 dark:border-neutral-800">
        <strong>RepairFlow</strong>
      </header>
      <main className="mx-auto w-full max-w-3xl space-y-4 p-4">
        <h1 className="text-2xl font-semibold">ร้านถูกระงับ ใช้งานไม่ได้</h1>
        <Button variant="secondary" onClick={() => logOut(loginPath())}>
          ออกจากระบบ
        </Button>
      </main>
    </>
  );
}
