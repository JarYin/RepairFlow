"use client";

import type { NotificationPage } from "@repairflow/contracts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, ErrorNote } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { useOnReturnToTab, useUnread } from "./unread";

/**
 * A Customer reads their Notifications in the Portal, and their links go to their own
 * pages instead of the staff ones.
 */
export function NotificationList({ portal = false }: { portal?: boolean }) {
  const router = useRouter();
  const base = portal ? "/portal/notifications" : "/notifications";
  const page = Number(useSearchParams().get("page") ?? 1);
  const { data, error, reload } = useLoad<NotificationPage>(
    `/api/notifications?page=${page}`,
  );
  useOnReturnToTab(reload);
  const unread = useUnread();
  const [failure, setFailure] = useState<unknown>();

  async function markRead(id: string) {
    try {
      await api("POST", `/api/notifications/${id}/read`);
      setFailure(undefined);
      reload();
      unread.reload();
    } catch (caught) {
      setFailure(caught);
    }
  }

  const goTo = (target: number) => router.push(`${base}?page=${target}`);
  const problem = failure ?? error;

  return (
    <>
      <h1 className="text-2xl font-semibold">Notifications</h1>
      <ErrorNote>{problem ? errorMessage(problem) : null}</ErrorNote>

      {data && data.items.length > 0 && (
        <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {data.items.map((item) => (
            <li key={item.id} className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1 space-y-1">
                <p className={item.readAt ? "text-neutral-500" : "font-medium"}>
                  {item.body}
                </p>
                <p className="text-xs text-neutral-500">
                  {dateTime(item.createdAt)}
                  {item.workOrderId && (
                    <>
                      {" · "}
                      <Link
                        className="text-blue-600 underline"
                        href={
                          portal
                            ? `/portal/work-orders/${item.workOrderId}`
                            : `/work-orders/${item.workOrderId}`
                        }
                      >
                        {portal ? "ดูงานซ่อม" : "ดู Work Order"}
                      </Link>
                    </>
                  )}
                </p>
              </div>
              {!item.readAt && (
                <Button variant="secondary" onClick={() => markRead(item.id)}>
                  อ่านแล้ว
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {data?.total === 0 && (
        <p className="text-sm text-neutral-500">ยังไม่มี Notification</p>
      )}
      {data && data.total > data.pageSize && (
        <div className="flex items-center gap-3 text-sm">
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => goTo(page - 1)}
          >
            ก่อนหน้า
          </Button>
          หน้า {page} จาก {Math.ceil(data.total / data.pageSize)}
          <Button
            variant="secondary"
            disabled={page * data.pageSize >= data.total}
            onClick={() => goTo(page + 1)}
          >
            ถัดไป
          </Button>
        </div>
      )}
    </>
  );
}
