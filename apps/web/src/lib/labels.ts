import type { UserRole, WorkOrderStatus } from "@repairflow/contracts";

export const STATUS_LABELS: Record<WorkOrderStatus, string> = {
  RECEIVED: "รับเครื่องแล้ว",
  DIAGNOSING: "กำลังตรวจ",
  WAITING_FOR_APPROVAL: "รออนุมัติ",
  WAITING_FOR_PARTS: "รออะไหล่",
  IN_PROGRESS: "กำลังซ่อม",
  COMPLETED: "ซ่อมเสร็จ",
  DELIVERED: "คืนเครื่องแล้ว",
  CANCELLED: "ยกเลิก",
};

export const ROLE_LABELS: Record<UserRole, string> = {
  OWNER: "Owner",
  RECEPTIONIST: "Receptionist",
  TECHNICIAN: "Technician",
  CUSTOMER: "Customer",
};

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
  });

export const date = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("th-TH", {
    dateStyle: "medium",
  });
