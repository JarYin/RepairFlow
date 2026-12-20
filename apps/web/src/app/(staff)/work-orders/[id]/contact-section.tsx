"use client";

import type {
  ContactTask,
  DecisionChannel,
  WorkOrderContactTasks,
  WorkOrderDetail,
} from "@repairflow/contracts";
import { useState, type FormEvent } from "react";
import { Button, Card, ErrorNote, Field, Select } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { useMe } from "../../staff-shell";

const CHANNEL_TEXT: Record<DecisionChannel, string> = {
  PORTAL: "Portal",
  PHONE: "โทรศัพท์",
  WALK_IN: "มาที่ร้าน",
  OTHER: "อื่น ๆ",
};
// A Task is closed by the Shop reaching out, which the Portal never is.
const SHOP_CHANNELS = ["PHONE", "WALK_IN", "OTHER"] as const;

/**
 * Section E of the Work Order: how the Customer was told the repair is done. A Customer
 * who can sign in got a Notification. Any other has a Task, which stays open until
 * someone at the Shop says how they got in touch (AC-27, AC-28). The API checks every
 * request; this only shows what would be accepted.
 */
export function ContactSection({
  order,
  path,
}: {
  order: WorkOrderDetail;
  path: string;
}) {
  const me = useMe();
  const contact = useLoad<WorkOrderContactTasks>(
    `${path}/contact-tasks`,
    order.status,
  );
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  const data = contact.data;
  // Nothing was done to tell this Customer, so there is nothing to show.
  if (!data || (data.tasks.length === 0 && !data.notificationSentAt)) {
    return contact.error != null ? (
      <ErrorNote>{errorMessage(contact.error)}</ErrorNote>
    ) : null;
  }

  async function close(task: ContactTask, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const contactChannel = String(
      new FormData(event.currentTarget).get("channel"),
    );
    setBusy(true);
    setProblem(undefined);
    try {
      // Closing is decided by one conditional update, so pressing twice does no harm.
      contact.setData(
        await api<WorkOrderContactTasks>(
          "POST",
          `${path}/contact-tasks/${task.id}/close`,
          { contactChannel },
        ),
      );
    } catch (failure) {
      setProblem(errorMessage(failure));
      contact.reload();
    }
    setBusy(false);
  }

  return (
    <Card title="ติดต่อ Customer">
      <ErrorNote>{problem}</ErrorNote>
      {data.notificationSentAt && (
        <p className="text-sm">
          ส่ง Notification ให้ Customer แล้วเมื่อ{" "}
          {dateTime(data.notificationSentAt)}
        </p>
      )}
      <ul aria-label="Customer Contact Tasks" className="space-y-3">
        {data.tasks.map((task) => (
          <li key={task.id} className="space-y-2 text-sm">
            {task.status === "DONE" ? (
              <p>
                ติดต่อแล้วโดย {task.contactedBy}{" "}
                {task.contactChannel && `ทาง${CHANNEL_TEXT[task.contactChannel]}`}
                {task.contactedAt && ` · ${dateTime(task.contactedAt)}`}
              </p>
            ) : (
              <>
                <p>
                  ยังไม่ได้ติดต่อ Customer ว่าซ่อมเสร็จแล้ว (Customer
                  ไม่มีบัญชีที่รับ Notification ได้)
                </p>
                {data.canClose && (
                  <form
                    onSubmit={(event) => void close(task, event)}
                    aria-label="บันทึกการติดต่อ"
                    className="flex flex-wrap items-end gap-3"
                  >
                    <Field label="ช่องทางที่ติดต่อ">
                      <Select name="channel" defaultValue="" required>
                        <option value="" disabled>
                          เลือกช่องทาง
                        </option>
                        {SHOP_CHANNELS.map((channel) => (
                          <option key={channel} value={channel}>
                            {CHANNEL_TEXT[channel]}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <span className="pb-2 text-neutral-500">
                      ติดต่อโดย {me.user.displayName}
                    </span>
                    <Button type="submit" disabled={busy}>
                      บันทึกการติดต่อ
                    </Button>
                  </form>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
