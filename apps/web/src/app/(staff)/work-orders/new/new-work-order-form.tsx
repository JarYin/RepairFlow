"use client";

import {
  MAX_IMAGES_PER_WORK_ORDER,
  type CustomerWithDevices,
  type WorkOrderDetail,
} from "@repairflow/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  Button,
  Card,
  ErrorNote,
  Field,
  Input,
  Select,
  Textarea,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { compressImage } from "@/lib/compress-image";
import { useLoad } from "@/lib/use-load";

const NEW = "new";

export function NewWorkOrderForm() {
  const router = useRouter();
  const [term, setTerm] = useState("");
  const [customerId, setCustomerId] = useState(NEW);
  const [deviceId, setDeviceId] = useState(NEW);
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const customers = useLoad<CustomerWithDevices[]>(
    `/api/customers?q=${encodeURIComponent(term)}`,
  );
  const customer = customers.data?.find((one) => one.id === customerId);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    setBusy(true);
    setError(undefined);
    let created: WorkOrderDetail;
    try {
      created = await api<WorkOrderDetail>("POST", "/api/work-orders", {
        customer: customer
          ? { id: customer.id }
          : { name: text("name"), phone: text("phone") },
        device:
          customer && deviceId !== NEW
            ? { id: deviceId }
            : {
                brand: text("brand"),
                model: text("model"),
                serialNumber: text("serialNumber"),
              },
        problemDescription: text("problemDescription"),
        promisedDate: text("promisedDate") || undefined,
      });
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
      return;
    }

    // The Work Order exists now. A photo that fails must not undo or block it (AC-08).
    let failed = 0;
    for (const photo of photos) {
      try {
        await api(
          "POST",
          `/api/work-orders/${created.id}/images`,
          await compressImage(photo),
        );
      } catch {
        failed += 1;
      }
    }
    router.push(
      `/work-orders/${created.id}${failed ? `?failedPhotos=${failed}` : ""}`,
    );
  }

  return (
    <>
      <Link className="text-sm text-blue-600 underline" href="/work-orders">
        ← Work Orders
      </Link>
      <h1 className="text-2xl font-semibold">เปิด Work Order</h1>
      <form onSubmit={submit} className="space-y-4">
        <Card title="1. Customer">
          <Field label="ค้นหา Customer เดิม" hint="ชื่อหรือเบอร์โทร">
            <Input
              value={term}
              onChange={(event) => {
                setTerm(event.target.value);
                setCustomerId(NEW);
                setDeviceId(NEW);
              }}
            />
          </Field>
          <Field label="Customer">
            <Select
              value={customerId}
              onChange={(event) => {
                setCustomerId(event.target.value);
                setDeviceId(NEW);
              }}
            >
              <option value={NEW}>+ Customer ใหม่</option>
              {customers.data?.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.name} {one.phone}
                </option>
              ))}
            </Select>
          </Field>
          {!customer && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="ชื่อ Customer *">
                <Input name="name" required />
              </Field>
              <Field label="เบอร์โทร">
                <Input name="phone" type="tel" />
              </Field>
            </div>
          )}
        </Card>

        <Card title="2. Device">
          {customer && customer.devices.length > 0 && (
            <Field label="Device ของ Customer นี้">
              <Select
                value={deviceId}
                onChange={(event) => setDeviceId(event.target.value)}
              >
                <option value={NEW}>+ Device ใหม่</option>
                {customer.devices.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.brand} {one.model} {one.serialNumber}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {(!customer || deviceId === NEW) && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="ยี่ห้อ">
                <Input name="brand" />
              </Field>
              <Field label="รุ่น *">
                <Input name="model" required />
              </Field>
              <Field label="Serial number">
                <Input name="serialNumber" />
              </Field>
            </div>
          )}
        </Card>

        <Card title="3. งาน">
          <Field label="อาการเสีย *">
            <Textarea name="problemDescription" required />
          </Field>
          <Field label="Promised Date">
            <Input type="date" name="promisedDate" />
          </Field>
          <Field
            label={`รูปภาพ (ไม่เกิน ${MAX_IMAGES_PER_WORK_ORDER} รูป)`}
            error={
              photos.length > MAX_IMAGES_PER_WORK_ORDER
                ? "เลือกรูปมากเกินไป"
                : undefined
            }
          >
            <Input
              type="file"
              accept="image/*"
              multiple
              onChange={(event) =>
                setPhotos(Array.from(event.target.files ?? []))
              }
            />
          </Field>
        </Card>

        <ErrorNote>{error}</ErrorNote>
        <Button
          type="submit"
          disabled={busy || photos.length > MAX_IMAGES_PER_WORK_ORDER}
        >
          สร้าง Work Order
        </Button>
      </form>
    </>
  );
}
