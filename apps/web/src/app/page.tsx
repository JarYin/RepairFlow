import Link from "next/link";
import { Narrow } from "@/components/ui";
import { ApiStatus } from "./api-status";
import { ShopPicker } from "./shop-picker";

export default function Home() {
  return (
    <Narrow title="RepairFlow">
      <p className="text-sm text-neutral-500">
        ระบบบริหารงานซ่อมสำหรับร้านซ่อมอุปกรณ์อิเล็กทรอนิกส์
      </p>
      <ShopPicker />
      <p className="text-sm">
        ยังไม่มีร้าน?{" "}
        <Link className="text-blue-600 underline" href="/signup">
          สมัครร้านใหม่
        </Link>
      </p>
      <div className="text-xs text-neutral-500">
        <ApiStatus />
      </div>
    </Narrow>
  );
}
