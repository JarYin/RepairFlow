"use client";

import { passwordSchema, type Me } from "@repairflow/contracts";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button, ErrorNote, Field, Input, Narrow } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { homePath, rememberShop } from "@/lib/session";

/** Where an invite or reset link lands. */
export function AccessForm({ shopSlug }: { shopSlug: string }) {
  const router = useRouter();
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get("password");
    const password = passwordSchema.safeParse(value);
    if (!password.success) {
      setError(password.error.issues[0].message);
      return;
    }
    // After the #, which browsers never send, so the token stays out of server logs.
    const token = window.location.hash.slice(1);
    try {
      const me = await api<Me>("POST", "/api/auth/access-link", {
        shopSlug,
        token,
        password: password.data,
      });
      rememberShop(shopSlug);
      router.push(homePath(me.user.role));
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  return (
    <Narrow title="ตั้งรหัสผ่าน">
      <p className="text-sm text-neutral-500">ร้าน {shopSlug}</p>
      <form method="post" className="space-y-3" onSubmit={submit}>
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
          บันทึกและเข้าใช้งาน
        </Button>
      </form>
    </Narrow>
  );
}
