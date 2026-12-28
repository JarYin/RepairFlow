"use client";

import type { UnreadNotifications } from "@repairflow/contracts";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { useLoad } from "@/lib/use-load";

// ADR-0006: Notifications are asked for when a page opens and when the tab comes back.
// No polling, which would keep the database awake.

export function useOnReturnToTab(reload: () => void) {
  useEffect(() => {
    const onChange = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [reload]);
}

const UnreadContext = createContext({ count: 0, reload: () => {} });

/** The unread count, and how to ask for it again after marking one. */
export const useUnread = () => useContext(UnreadContext);

export function UnreadProvider({ children }: { children: ReactNode }) {
  // The shell stays up between pages, so the path says when a new one opens.
  const { data, reload } = useLoad<UnreadNotifications>(
    "/api/notifications/unread-count",
    usePathname(),
  );
  useOnReturnToTab(reload);

  return (
    <UnreadContext.Provider value={{ count: data?.count ?? 0, reload }}>
      {children}
    </UnreadContext.Provider>
  );
}

export function NotificationsLink({
  href = "/notifications",
}: {
  href?: string;
}) {
  const { count } = useUnread();
  return (
    <Link href={href}>
      Notifications
      {count > 0 && (
        <>
          {" "}
          <span className="rounded-full bg-blue-600 px-1.5 text-xs text-white">
            {count}
          </span>
        </>
      )}
    </Link>
  );
}
