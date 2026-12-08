"use client";

import type {
  MoveInQueueRequest,
  QueuedPartRequest,
} from "@repairflow/contracts";
import Link from "next/link";
import { useState } from "react";
import { Button, ErrorNote } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";

const HEADINGS = [
  "ลำดับ",
  "Part",
  "จำนวนที่ขาด",
  "Work Order",
  "ขอเมื่อ",
  "เลื่อน",
];

const MOVES: [MoveInQueueRequest["direction"], string, string][] = [
  ["UP", "↑", "ขึ้น"],
  ["DOWN", "↓", "ลง"],
];

/** What is waiting for stock, each Part's head first. Only the Owner is given this. */
export function PartQueue() {
  const { data, error, reload } =
    useLoad<QueuedPartRequest[]>("/api/part-requests");
  const [problem, setProblem] = useState<string>();
  const [moving, setMoving] = useState(false);

  async function move(id: string, direction: MoveInQueueRequest["direction"]) {
    setProblem(undefined);
    setMoving(true);
    try {
      await api("POST", `/api/part-requests/${id}/move`, { direction });
    } catch (failure) {
      setProblem(errorMessage(failure));
    }
    // Refused or not, stock may have reached the queue since it was read.
    reload();
    setMoving(false);
  }

  // The API sends each Part's requests together, so a run of them is its queue.
  const rows = (data ?? []).map((request, index) => {
    const samePart = (other?: QueuedPartRequest) =>
      other?.part.id === request.part.id;
    return {
      request,
      place: data!.slice(0, index + 1).filter(samePart).length,
      first: !samePart(data![index - 1]),
      last: !samePart(data![index + 1]),
    };
  });

  return (
    <>
      <ErrorNote>
        {problem ?? (error ? errorMessage(error) : null)}
      </ErrorNote>

      {rows.length > 0 && (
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
              {rows.map(({ request, place, first, last }) => (
                <tr
                  key={request.id}
                  className="border-b border-neutral-100 dark:border-neutral-900"
                >
                  <td className="p-2 tabular-nums">{place}</td>
                  <td className="p-2">{request.part.name}</td>
                  <td className="p-2 tabular-nums">{request.quantity}</td>
                  <td className="p-2 whitespace-nowrap">
                    <Link
                      className="text-blue-600 underline"
                      href={`/work-orders/${request.workOrder.id}`}
                    >
                      WO-{request.workOrder.number}
                    </Link>
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    {dateTime(request.requestedAt)}
                  </td>
                  <td className="p-2 whitespace-nowrap">
                    <div className="flex gap-2">
                      {MOVES.map(([direction, arrow, word]) => (
                        <Button
                          key={direction}
                          variant="secondary"
                          aria-label={`เลื่อน WO-${request.workOrder.number} ${request.part.name} ${word}`}
                          disabled={
                            moving || (direction === "UP" ? first : last)
                          }
                          onClick={() => move(request.id, direction)}
                        >
                          {arrow}
                        </Button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data?.length === 0 && (
        <p className="text-sm text-neutral-500">ไม่มี Part Request ที่รออยู่</p>
      )}
    </>
  );
}
