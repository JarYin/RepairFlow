"use client";

import {
  workOrderStatusSchema,
  type Technician,
  type WorkOrderPage,
} from "@repairflow/contracts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import {
  Button,
  ErrorNote,
  Field,
  Input,
  Select,
  StatusBadge,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { date, STATUS_LABELS } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { useMe } from "../staff-shell";

export function WorkOrderList() {
  const router = useRouter();
  const me = useMe();
  // The filters live in the URL, so going back keeps them.
  const params = useSearchParams();
  const query = params.toString();
  const { data, error } = useLoad<WorkOrderPage>(`/api/work-orders?${query}`);
  const technicians = useLoad<Technician[]>("/api/users/technicians");
  const page = Number(params.get("page") ?? 1);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, key) => {
      if (value) next.set(key, String(value));
    });
    router.push(`/work-orders?${next}`);
  }

  const goTo = (target: number) => {
    const next = new URLSearchParams(params);
    next.set("page", String(target));
    router.push(`/work-orders?${next}`);
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Work Orders</h1>
        {(me.user.role === "OWNER" || me.user.role === "RECEPTIONIST") && (
          <Link
            href="/work-orders/new"
            className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white"
          >
            + เปิด Work Order
          </Link>
        )}
      </div>

      <form
        key={query}
        onSubmit={search}
        className="grid items-end gap-3 sm:grid-cols-3"
      >
        <Field label="ค้นหา" hint="เลข WO, รุ่น หรืออาการ">
          <Input name="q" defaultValue={params.get("q") ?? ""} />
        </Field>
        <Field label="Customer" hint="ชื่อหรือเบอร์โทร">
          <Input name="customer" defaultValue={params.get("customer") ?? ""} />
        </Field>
        <Field label="สถานะ">
          <Select name="status" defaultValue={params.get("status") ?? ""}>
            <option value="">ทั้งหมด</option>
            {workOrderStatusSchema.options.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Technician">
          {/* Remounted when the names arrive, so the current choice shows. */}
          <Select
            key={technicians.data?.length}
            name="technicianId"
            defaultValue={params.get("technicianId") ?? ""}
          >
            <option value="">ทั้งหมด</option>
            {technicians.data?.map((one) => (
              <option key={one.id} value={one.id}>
                {one.displayName}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="รับเครื่องตั้งแต่">
          <Input
            type="date"
            name="from"
            defaultValue={params.get("from") ?? ""}
          />
        </Field>
        <Field label="ถึง">
          <Input type="date" name="to" defaultValue={params.get("to") ?? ""} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="overdue"
            value="true"
            defaultChecked={params.get("overdue") === "true"}
          />
          เฉพาะงานเกินกำหนด
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="openContactTask"
            value="true"
            defaultChecked={params.get("openContactTask") === "true"}
          />
          เฉพาะงานที่ยังไม่ได้ติดต่อ Customer
        </label>
        <Button type="submit" variant="secondary">
          กรอง
        </Button>
      </form>

      <ErrorNote>{error ? errorMessage(error) : null}</ErrorNote>

      {data && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800">
                  {[
                    "WO",
                    "สถานะ",
                    "Technician",
                    "Customer",
                    "Device",
                    "Promised Date",
                  ].map((heading) => (
                    <th key={heading} className="p-2">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-neutral-100 dark:border-neutral-900"
                  >
                    <td className="p-2 whitespace-nowrap">
                      <Link
                        className="text-blue-600 underline"
                        href={`/work-orders/${item.id}`}
                      >
                        WO-{item.number}
                      </Link>
                    </td>
                    <td className="p-2">
                      <StatusBadge status={item.status} />
                    </td>
                    <td className="p-2">
                      {item.technician?.displayName ?? "-"}
                    </td>
                    <td className="p-2">
                      {item.customer.name}
                      {item.openContactTask && (
                        <span className="ml-1 font-medium text-amber-700 dark:text-amber-400">
                          รอติดต่อ
                        </span>
                      )}
                    </td>
                    <td className="p-2">{item.device.model}</td>
                    <td className="p-2 whitespace-nowrap">
                      {item.promisedDate ? date(item.promisedDate) : "-"}
                      {item.overdue && (
                        <span className="ml-1 font-medium text-red-600">
                          เกินกำหนด
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.total === 0 && (
            <p className="text-sm text-neutral-500">ไม่พบ Work Order</p>
          )}
          {data.total > data.pageSize && (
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
      )}
    </>
  );
}
