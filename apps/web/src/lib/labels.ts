import type {
  DecisionChannel,
  QuotationStatus,
  StockBucket,
  UserRole,
  WorkOrderStatus,
} from "@repairflow/contracts";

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

export const QUOTATION_STATUS_TEXT: Record<QuotationStatus, string> = {
  DRAFT: "ร่าง",
  SENT: "รอคำตอบ",
  APPROVED: "อนุมัติแล้ว",
  REJECTED: "ปฏิเสธแล้ว",
  SUPERSEDED: "ถูกแทนแล้ว",
};

export const CHANNEL_TEXT: Record<DecisionChannel, string> = {
  PORTAL: "Portal",
  PHONE: "โทรศัพท์",
  WALK_IN: "มาที่ร้าน",
  OTHER: "อื่น ๆ",
};

// The channels a person at the Shop can name: the Portal is the Customer's own.
export const SHOP_CHANNELS = ["PHONE", "WALK_IN", "OTHER"] as const;

export const BUCKET_LABELS: Record<StockBucket, string> = {
  AVAILABLE: "Available",
  RESERVED: "Reserved",
  QUARANTINE: "Quarantine",
  DEFECTIVE: "Defective",
  AT_VENDOR: "At Vendor",
  WORK_ORDER: "งาน",
  EXTERNAL: "ภายนอก",
};

// Money travels as satang, and people type and read baht.
export const toSatang = (baht: string) => Math.round(Number(baht) * 100);
export const toBaht = (satang: number) => (satang / 100).toFixed(2);

export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
  });

export const date = (day: string) =>
  new Date(`${day}T00:00:00`).toLocaleDateString("th-TH", {
    dateStyle: "medium",
  });
