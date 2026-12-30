"use client";

import type { Me } from "@repairflow/contracts";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ErrorNote, Field, Input, Narrow } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { homePath, rememberShop } from "@/lib/session";

export function LoginForm({ shopSlug }: { shopSlug: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(undefined);
    try {
      const me = await api<Me>("POST", "/api/auth/login", {
        shopSlug,
        ...values,
      });
      rememberShop(shopSlug);
      router.push(homePath(me.user.role));
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <Narrow title="เข้าสู่ระบบ">
      <p className="text-sm text-neutral-500">ร้าน {shopSlug}</p>
      <form method="post" className="space-y-3" onSubmit={submit}>
        <Field label="ชื่อผู้ใช้" hint="Customer ใช้เบอร์โทรที่ให้ร้านไว้">
          <Input
            name="loginId"
            autoComplete="username"
            autoCapitalize="none"
            required
          />
        </Field>
        <Field label="รหัสผ่าน">
          <Input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" className="w-full" disabled={busy}>
          เข้าสู่ระบบ
        </Button>
      </form>
      <Link
        className="text-sm text-blue-600 underline"
        href={`/s/${shopSlug}/recover`}
      >
        Owner ลืมรหัสผ่าน
      </Link>
    </Narrow>
  );
}
