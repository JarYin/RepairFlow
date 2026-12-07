import type { WorkOrderStatus } from "@repairflow/contracts";
import type { ComponentProps, ReactNode } from "react";
import { STATUS_LABELS } from "@/lib/labels";

const control =
  "w-full rounded-md border border-neutral-300 bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-neutral-700";

const BUTTON = {
  primary: "bg-blue-600 text-white hover:bg-blue-700",
  secondary:
    "border border-neutral-300 hover:bg-neutral-100 dark:border-neutral-700 dark:hover:bg-neutral-800",
  danger: "bg-red-600 text-white hover:bg-red-700",
};

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof BUTTON }) {
  return (
    <button
      type="button"
      className={`rounded-md px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-50 ${BUTTON[variant]} ${className}`}
      {...props}
    />
  );
}

export const Input = (props: ComponentProps<"input">) => (
  <input className={control} {...props} />
);

export const Select = (props: ComponentProps<"select">) => (
  <select className={`${control} bg-background`} {...props} />
);

export const Textarea = (props: ComponentProps<"textarea">) => (
  <textarea className={control} rows={3} {...props} />
);

export function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-neutral-500">{hint}</span>}
      {error && <span className="block text-xs text-red-600">{error}</span>}
    </label>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p
      role="alert"
      className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200"
    >
      {children}
    </p>
  );
}

export function Card({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3 rounded-lg border border-neutral-200 p-4 dark:border-neutral-800">
      {title && <h2 className="font-semibold">{title}</h2>}
      {children}
    </section>
  );
}

export function StatusBadge({ status }: { status: WorkOrderStatus }) {
  return (
    <span className="inline-block whitespace-nowrap rounded-full border border-neutral-300 px-2 py-0.5 text-xs font-medium dark:border-neutral-700">
      {STATUS_LABELS[status]}
    </span>
  );
}

/** A narrow centred column for the signed-out pages. */
export function Narrow({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-4 p-4">
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
    </main>
  );
}
