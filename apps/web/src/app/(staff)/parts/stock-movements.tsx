"use client";

import type { Part, StockMovementPage } from "@repairflow/contracts";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, ErrorNote, Field, Select } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { BUCKET_LABELS, dateTime, toBaht } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";

const HEADINGS = [
  "เมื่อ",
  "ชนิด",
  "จาก → ไป",
  "Part",
  "จำนวน",
  "ต้นทุนต่อชิ้น (บาท)",
  "Work Order",
  "โดย",
];

/** The history, which nothing can change. Only the Owner is given this. */
export function StockMovements() {
  const router = useRouter();
  // The filter and the page live in the URL, so going back keeps them.
  const params = useSearchParams();
  const partId = params.get("partId") ?? "";
  const page = Number(params.get("page") ?? 1);
  const query = new URLSearchParams({
    ...(partId && { partId }),
    page: String(page),
  });
  const { data, error } = useLoad<StockMovementPage>(
    `/api/stock-movements?${query}`,
  );
  const parts = useLoad<Part[]>("/api/parts");

  const show = (filter: { partId: string; page?: number }) => {
    const next = new URLSearchParams({ tab: "movements" });
    if (filter.partId) next.set("partId", filter.partId);
    if (filter.page) next.set("page", String(filter.page));
    router.push(`/parts?${next}`);
  };

  return (
    <>
      <Field label="Part">
        {/* Remounted when the names arrive, so the current choice shows. */}
        <Select
          key={parts.data?.length}
          value={partId}
          onChange={(event) => show({ partId: event.target.value })}
        >
          <option value="">ทั้งหมด</option>
          {parts.data?.map((part) => (
            <option key={part.id} value={part.id}>
              {part.name}
            </option>
          ))}
        </Select>
      </Field>

      <ErrorNote>{error ? errorMessage(error) : null}</ErrorNote>

      {data && data.items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 dark:border-neutral-800">
                {HEADINGS.map((heading) => (
                  <th key={heading} className="p-2 whitespace-nowrap">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.items.map((movement) => (
                <tr
                  key={movement.id}
                  className="border-b border-neutral-100 dark:border-neutral-900"
                >
                  <td className="p-2 whitespace-nowrap">
                    {dateTime(movement.createdAt)}
                  </td>
                  <td className="p-2">
                    {movement.type}
                    {/* Why it was done, where the movement says. */}
                    <span className="block text-xs text-neutral-500">
                      {[
                        movement.defectReason,
                        movement.vendorAction,
                        movement.reason,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    {BUCKET_LABELS[movement.from]} →{" "}
                    {BUCKET_LABELS[movement.to]}
                  </td>
                  <td className="p-2">{movement.part.name}</td>
                  <td className="p-2 text-right tabular-nums">
                    {movement.quantity}
                  </td>
                  <td className="p-2 text-right tabular-nums">
                    {movement.unitCostSatang === null
                      ? "-"
                      : toBaht(movement.unitCostSatang)}
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    {movement.workOrderId ? (
                      <Link
                        className="text-blue-600 underline"
                        href={`/work-orders/${movement.workOrderId}`}
                      >
                        ดูงาน
                      </Link>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="p-2">{movement.actor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data?.total === 0 && (
        <p className="text-sm text-neutral-500">ยังไม่มี Stock Movement</p>
      )}
      {data && data.total > data.pageSize && (
        <div className="flex items-center gap-3 text-sm">
          <Button
            variant="secondary"
            disabled={page <= 1}
            onClick={() => show({ partId, page: page - 1 })}
          >
            ก่อนหน้า
          </Button>
          หน้า {page} จาก {Math.ceil(data.total / data.pageSize)}
          <Button
            variant="secondary"
            disabled={page * data.pageSize >= data.total}
            onClick={() => show({ partId, page: page + 1 })}
          >
            ถัดไป
          </Button>
        </div>
      )}
    </>
  );
}
