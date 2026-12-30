"use client";

import {
  MAX_IMAGES_PER_WORK_ORDER,
  type InvitedUser,
  type Technician,
  type WorkOrderDetail,
  type WorkOrderParts,
  type WorkOrderStatus,
} from "@repairflow/contracts";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  Button,
  Card,
  ErrorNote,
  Field,
  Input,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { compressImage } from "@/lib/compress-image";
import { date, dateTime, STATUS_LABELS } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { PartsInWork } from "./parts-in-work";
import { ContactSection } from "./contact-section";
import { PaymentSection } from "./payment-section";
import { useMe } from "../../staff-shell";
import { Photo } from "./photo";
import { QuotationSection } from "./quotation-section";

const INVITE_BUTTON = {
  NONE: "เชิญ Customer",
  INVITED: "ออกลิงก์ใหม่",
  ACTIVE: "ออกลิงก์ reset รหัสผ่าน",
  DISABLED: "เชิญ Customer",
};

const CUSTOMER_USER = {
  NONE: "ยังไม่มี User",
  INVITED: "มี User รอรับคำเชิญ",
  ACTIVE: "มี User แล้ว",
  DISABLED: "User ถูกปิด",
};

export function WorkOrderView({
  id,
  failedPhotos,
}: {
  id: string;
  failedPhotos: number;
}) {
  const path = `/api/work-orders/${id}`;
  const { shop } = useMe();
  const { data: order, error, setData } = useLoad<WorkOrderDetail>(path);
  const [link, setLink] = useState<{ url: string; ends: string }>();
  const technicians = useLoad<Technician[]>("/api/users/technicians");
  // Read once for the two sections that show it, so that they cannot disagree. A new
  // status may have reserved, queued or released something.
  const parts = useLoad<WorkOrderParts>(`${path}/parts`, order?.status);
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (!order) {
    return error ? (
      <ErrorNote>{errorMessage(error)}</ErrorNote>
    ) : (
      <p>กำลังโหลด…</p>
    );
  }

  // Every action answers with the Work Order as it now is. A failed one changes nothing.
  async function act(work: () => Promise<WorkOrderDetail>) {
    setBusy(true);
    setProblem(undefined);
    try {
      setData(await work());
    } catch (failure) {
      setProblem(errorMessage(failure));
    }
    setBusy(false);
  }

  async function inviteCustomer() {
    setBusy(true);
    setProblem(undefined);
    try {
      const issued = await api<InvitedUser>(
        "POST",
        `/api/customers/${order!.customer.id}/access-link`,
      );
      setLink({
        // After the #, which browsers never send, so the token stays out of server logs.
        url: `${window.location.origin}/s/${shop.slug}/access#${issued.link.token}`,
        ends: dateTime(issued.link.expiresAt),
      });
      // The Work Order now says the Customer has a User.
      setData({
        ...order!,
        customerUser: { status: issued.user.status },
      });
    } catch (failure) {
      setProblem(errorMessage(failure));
    }
    setBusy(false);
  }

  const changeStatus = (to: WorkOrderStatus, reason?: string) =>
    act(() => api("POST", `${path}/status`, { to, reason }));

  function cancel(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason"));
    void changeStatus("CANCELLED", reason);
  }

  function saveNotes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const repairNotes = String(
      new FormData(event.currentTarget).get("repairNotes"),
    );
    void act(() => api("PUT", `${path}/repair-notes`, { repairNotes }));
  }

  // Cancelling has its own form, and returning the device is in the Payment section.
  const forward = order.allowed.statuses.filter(
    (to) => to !== "CANCELLED" && to !== "DELIVERED",
  );
  const { device, customer, technician } = order;

  return (
    <>
      <Link className="text-sm text-blue-600 underline" href="/work-orders">
        ← Work Orders
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">WO-{order.number}</h1>
        <StatusBadge status={order.status} />
        {order.promisedDate && (
          <span className="text-sm">
            Promised Date {date(order.promisedDate)}
          </span>
        )}
        {order.overdue && (
          <span className="text-sm font-medium text-red-600">เกินกำหนด</span>
        )}
      </div>

      {failedPhotos > 0 && (
        <ErrorNote>
          เปิดงานแล้ว แต่อัปโหลดรูปไม่สำเร็จ {failedPhotos} รูป
          ลองแนบใหม่ด้านล่างได้
        </ErrorNote>
      )}
      <ErrorNote>{problem}</ErrorNote>

      {link && (
        <Card title={`ลิงก์ของ ${customer.name}`}>
          <p className="text-sm">
            ส่งลิงก์นี้ให้ Customer เอง ใช้ได้ครั้งเดียว หมดอายุ {link.ends}{" "}
            และจะไม่แสดงอีก ออกลิงก์ใหม่แล้วลิงก์เดิมใช้ไม่ได้ ชื่อผู้ใช้ของ
            Customer คือเบอร์โทรที่ให้ร้านไว้
          </p>
          <Input
            aria-label="ลิงก์"
            readOnly
            value={link.url}
            onFocus={(event) => event.target.select()}
          />
        </Card>
      )}

      <Card title="ข้อมูลงาน">
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[8rem_1fr]">
          <dt className="text-neutral-500">Customer</dt>
          <dd className="flex flex-wrap items-center gap-2">
            <span>
              {customer.name} {customer.phone}
            </span>
            <span className="text-neutral-500">
              ({CUSTOMER_USER[order.customerUser?.status ?? "NONE"]})
            </span>
            {order.allowed.inviteCustomer && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void inviteCustomer()}
              >
                {INVITE_BUTTON[order.customerUser?.status ?? "NONE"]}
              </Button>
            )}
          </dd>
          <dt className="text-neutral-500">Device</dt>
          <dd>
            {device.brand} {device.model} {device.serialNumber}
          </dd>
          <dt className="text-neutral-500">อาการ</dt>
          <dd className="whitespace-pre-wrap">{order.problemDescription}</dd>
          {order.cancellationReason && (
            <>
              <dt className="text-neutral-500">เหตุผลยกเลิก</dt>
              <dd>{order.cancellationReason}</dd>
            </>
          )}
          <dt className="text-neutral-500">Technician</dt>
          <dd>
            {order.allowed.assignTechnician ? (
              <Select
                aria-label="Technician"
                disabled={busy}
                value={technician?.id ?? ""}
                onChange={(event) =>
                  void act(() =>
                    api("PUT", `${path}/technician`, {
                      technicianUserId: event.target.value || null,
                    }),
                  )
                }
              >
                <option value="">ยังไม่มอบหมาย</option>
                {/* The current one stays listed even if since disabled. */}
                {technician &&
                  !technicians.data?.some((one) => one.id === technician.id) && (
                    <option value={technician.id}>
                      {technician.displayName}
                    </option>
                  )}
                {technicians.data?.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.displayName}
                  </option>
                ))}
              </Select>
            ) : (
              (technician?.displayName ?? "ยังไม่มอบหมาย")
            )}
          </dd>
        </dl>
      </Card>

      {(forward.length > 0 ||
        order.allowed.statuses.includes("CANCELLED") ||
        order.waitingForParts) && (
        <Card title="เปลี่ยนสถานะ">
          {order.waitingForParts && (
            <p className="text-sm text-neutral-500">
              ซ่อมต่อไม่ได้เพราะรออะไหล่ ยังมี Part Request ค้างในคิว
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {forward.map((to) => (
              <Button
                key={to}
                disabled={busy}
                onClick={() => void changeStatus(to)}
              >
                → {STATUS_LABELS[to]}
              </Button>
            ))}
          </div>
          {order.allowed.statuses.includes("CANCELLED") && (
            <form onSubmit={cancel} className="flex flex-wrap items-end gap-2">
              <Field label="เหตุผลที่ยกเลิก">
                <Input name="reason" required />
              </Field>
              <Button type="submit" variant="danger" disabled={busy}>
                ยกเลิก Work Order
              </Button>
            </form>
          )}
        </Card>
      )}

      <QuotationSection
        order={order}
        path={path}
        parts={parts.data}
        onOrderChange={setData}
      />

      <Card title="ผลการซ่อม">
        {order.allowed.editRepairNotes ? (
          <form onSubmit={saveNotes} className="space-y-2">
            <Textarea
              key={order.repairNotes}
              name="repairNotes"
              aria-label="ผลการซ่อม"
              defaultValue={order.repairNotes ?? ""}
            />
            <Button type="submit" variant="secondary" disabled={busy}>
              บันทึก
            </Button>
          </form>
        ) : (
          <p className="whitespace-pre-wrap text-sm">
            {order.repairNotes ?? "ยังไม่มีบันทึก"}
          </p>
        )}
      </Card>

      <PartsInWork order={order} parts={parts} />

      <Card title={`รูปภาพ ${order.images.length}/${MAX_IMAGES_PER_WORK_ORDER}`}>
        <div className="flex flex-wrap gap-2">
          {order.images.map((image, index) => (
            <Photo
              key={image.id}
              src={`${path}/images/${image.id}`}
              label={`รูปที่ ${index + 1}`}
            />
          ))}
        </div>
        {order.allowed.addImage &&
          order.images.length < MAX_IMAGES_PER_WORK_ORDER && (
            <Field label="เพิ่มรูป">
              <Input
                type="file"
                accept="image/*"
                disabled={busy}
                onChange={(event) => {
                  const input = event.target;
                  const file = input.files?.[0];
                  if (!file) return;
                  void act(async () =>
                    api("POST", `${path}/images`, await compressImage(file)),
                  ).then(() => (input.value = ""));
                }}
              />
            </Field>
          )}
      </Card>

      <ContactSection order={order} path={path} />
      <PaymentSection order={order} path={path} onOrderChange={setData} />

      <Card title="Status History">
        <ul aria-label="Status History" className="space-y-1 text-sm">
          {order.history.map((entry) => (
            <li key={entry.changedAt}>
              <span className="text-neutral-500">
                {dateTime(entry.changedAt)}
              </span>{" "}
              {entry.from ? STATUS_LABELS[entry.from] : "(เปิดงาน)"} →{" "}
              {STATUS_LABELS[entry.to]} โดย {entry.changedBy}
              {entry.reason && ` — ${entry.reason}`}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
