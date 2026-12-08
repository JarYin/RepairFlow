"use client";

import { shopSlugSchema } from "@repairflow/contracts";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Field, Input } from "@/components/ui";

export function ShopPicker() {
  const router = useRouter();
  const [error, setError] = useState<string>();

  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        const value = new FormData(event.currentTarget).get("slug");
        const slug = shopSlugSchema.safeParse(value);
        if (slug.success) router.push(`/s/${slug.data}/login`);
        else setError(slug.error.issues[0].message);
      }}
    >
      <Field label="ชื่อ URL ของร้าน" error={error}>
        <Input name="slug" autoCapitalize="none" />
      </Field>
      <Button type="submit" className="w-full">
        ไปหน้าเข้าสู่ระบบ
      </Button>
    </form>
  );
}
