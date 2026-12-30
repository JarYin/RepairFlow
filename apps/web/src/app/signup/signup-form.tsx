"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  signupRequestSchema,
  type SignupRequest,
  type SignupResponse,
} from "@repairflow/contracts";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { RecoveryCodes } from "@/components/recovery-codes";
import { Button, ErrorNote, Field, Input, Narrow } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { rememberShop } from "@/lib/session";

export function SignupForm() {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [codes, setCodes] = useState<string[]>();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignupRequest>({ resolver: zodResolver(signupRequestSchema) });

  const submit = handleSubmit(async (values) => {
    setError(undefined);
    try {
      const created = await api<SignupResponse>(
        "POST",
        "/api/auth/signup",
        values,
      );
      rememberShop(created.shop.slug);
      setCodes(created.recoveryCodes);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  });

  if (codes) {
    return (
      <Narrow title="สมัครร้านสำเร็จ">
        <RecoveryCodes codes={codes} />
        <Button onClick={() => router.push("/work-orders")}>
          บันทึกแล้ว เริ่มใช้งาน
        </Button>
      </Narrow>
    );
  }

  return (
    <Narrow title="สมัครร้านใหม่">
      <form method="post" className="space-y-3" onSubmit={submit} noValidate>
        <Field label="ชื่อร้าน" error={errors.shopName?.message}>
          <Input {...register("shopName")} />
        </Field>
        <Field
          label="ชื่อ URL ของร้าน"
          hint="พนักงานเข้าที่ /s/ชื่อนี้/login"
          error={errors.shopSlug?.message}
        >
          <Input autoCapitalize="none" {...register("shopSlug")} />
        </Field>
        <Field label="ชื่อของคุณ" error={errors.ownerName?.message}>
          <Input autoComplete="name" {...register("ownerName")} />
        </Field>
        <Field label="ชื่อผู้ใช้" error={errors.loginId?.message}>
          <Input
            autoComplete="username"
            autoCapitalize="none"
            {...register("loginId")}
          />
        </Field>
        <Field
          label="รหัสผ่าน"
          hint="อย่างน้อย 10 ตัวอักษร"
          error={errors.password?.message}
        >
          <Input
            type="password"
            autoComplete="new-password"
            {...register("password")}
          />
        </Field>
        <ErrorNote>{error}</ErrorNote>
        <Button type="submit" className="w-full" disabled={isSubmitting}>
          สมัครร้าน
        </Button>
      </form>
    </Narrow>
  );
}
