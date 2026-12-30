"use client";

import { passwordSchema } from "@repairflow/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ErrorNote, Field, Input, Narrow } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { rememberShop } from "@/lib/session";

export function RecoverForm({ shopSlug }: { shopSlug: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const password = passwordSchema.safeParse(values.password);
    if (!password.success) {
      setError(password.error.issues[0].message);
      return;
    }
    try {
      await api("POST", "/api/auth/recover", { shopSlug, ...values });
      rememberShop(shopSlug);
      router.push("/work-orders");
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <Narrow title="กู้บัญชี Owner">
      <form method="post" className="space-y-3" onSubmit={submit}>
        <Field label="ชื่อผู้ใช้">
          <Input name="loginId" autoCapitalize="none" required />
        </Field>
        <Field label="Recovery code">
          <Input name="recoveryCode" autoCapitalize="none" required />
        </Field>
        <Field label="รหัสผ่านใหม่" hint="อย่างน้อย 10 ตัวอักษร">
          <Input
            name="password"
            type="password"
            autoComplete="new-password"
            required
          />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" className="w-full">
          ตั้งรหัสผ่านใหม่
        </Button>
      </form>
      <Link
        className="text-sm text-blue-600 underline"
        href={`/s/${shopSlug}/login`}
      >
        กลับไปหน้าเข้าสู่ระบบ
      </Link>
    </Narrow>
  );
}
