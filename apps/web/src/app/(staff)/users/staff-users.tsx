"use client";

import type { AccessLink, InvitedUser, User } from "@repairflow/contracts";
import { useState, type FormEvent } from "react";
import { RecoveryCodes } from "@/components/recovery-codes";
import {
  Button,
  Card,
  ErrorNote,
  Field,
  Input,
  Select,
} from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { dateTime, ROLE_LABELS } from "@/lib/labels";
import { useLoad } from "@/lib/use-load";
import { useMe } from "../staff-shell";

const STATUS = { INVITED: "รอรับคำเชิญ", ACTIVE: "ใช้งาน", DISABLED: "ปิดอยู่" };

export function StaffUsers() {
  const { shop } = useMe();
  const { data: users, error, reload } = useLoad<User[]>("/api/users");
  const [problem, setProblem] = useState<string>();
  const [link, setLink] = useState<{ name: string; url: string; ends: string }>();
  const [codes, setCodes] = useState<string[]>();

  async function act(work: () => Promise<void>) {
    setProblem(undefined);
    try {
      await work();
      reload();
    } catch (failure) {
      setProblem(errorMessage(failure));
    }
  }

  const show = (user: User, { token, expiresAt }: AccessLink) =>
    setLink({
      name: user.displayName,
      url: `${window.location.origin}/s/${shop.slug}/access#${token}`,
      ends: dateTime(expiresAt),
    });

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void act(async () => {
      const invited = await api<InvitedUser>(
        "POST",
        "/api/users",
        Object.fromEntries(new FormData(form)),
      );
      show(invited.user, invited.link);
      form.reset();
    });
  }

  function replaceCodes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    void act(async () => {
      const result = await api<{ recoveryCodes: string[] }>(
        "POST",
        "/api/auth/recovery-codes",
        Object.fromEntries(new FormData(form)),
      );
      setCodes(result.recoveryCodes);
      form.reset();
    });
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">พนักงาน</h1>
      <ErrorNote>{error ? errorMessage(error) : problem}</ErrorNote>

      {link && (
        <Card title={`ลิงก์ของ ${link.name}`}>
          <p className="text-sm">
            ส่งลิงก์นี้ให้เจ้าตัวเอง ใช้ได้ครั้งเดียว หมดอายุ {link.ends}{" "}
            และจะไม่แสดงอีก
          </p>
          <Input
            aria-label="ลิงก์"
            readOnly
            value={link.url}
            onFocus={(event) => event.target.select()}
          />
        </Card>
      )}

      <ul className="space-y-2">
        {users?.map((user) => (
          <li
            key={user.id}
            className="flex flex-wrap items-center gap-3 rounded-lg border border-neutral-200 p-3 text-sm dark:border-neutral-800"
          >
            <div className="mr-auto">
              <strong>{user.displayName}</strong>{" "}
              <span className="text-neutral-500">
                {user.loginId} · {STATUS[user.status]}
              </span>
            </div>
            {user.role === "OWNER" ? (
              ROLE_LABELS.OWNER
            ) : (
              <>
                <div>
                  <Select
                    aria-label={`บทบาทของ ${user.displayName}`}
                    value={user.role}
                    onChange={(event) =>
                      void act(() =>
                        api("PATCH", `/api/users/${user.id}`, {
                          role: event.target.value,
                        }),
                      )
                    }
                  >
                    <option value="RECEPTIONIST">Receptionist</option>
                    <option value="TECHNICIAN">Technician</option>
                  </Select>
                </div>
                {user.status !== "DISABLED" && (
                  <Button
                    variant="secondary"
                    onClick={() =>
                      void act(async () =>
                        show(
                          user,
                          await api("POST", `/api/users/${user.id}/access-link`),
                        ),
                      )
                    }
                  >
                    ออกลิงก์ใหม่
                  </Button>
                )}
                <Button
                  variant="secondary"
                  onClick={() =>
                    void act(() =>
                      api("PATCH", `/api/users/${user.id}`, {
                        disabled: user.status !== "DISABLED",
                      }),
                    )
                  }
                >
                  {user.status === "DISABLED" ? "เปิดบัญชี" : "ปิดบัญชี"}
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>

      <Card title="เชิญพนักงาน">
        <form onSubmit={invite} className="grid items-end gap-3 sm:grid-cols-4">
          <Field label="ชื่อ">
            <Input name="displayName" required />
          </Field>
          <Field label="ชื่อผู้ใช้">
            <Input
              name="loginId"
              autoCapitalize="none"
              minLength={3}
              required
            />
          </Field>
          <Field label="บทบาท">
            <Select name="role" defaultValue="TECHNICIAN">
              <option value="RECEPTIONIST">Receptionist</option>
              <option value="TECHNICIAN">Technician</option>
            </Select>
          </Field>
          <Button type="submit">เชิญ</Button>
        </form>
      </Card>

      <Card title="Recovery codes ของคุณ">
        {codes ? (
          <RecoveryCodes codes={codes} />
        ) : (
          <form
            method="post"
            onSubmit={replaceCodes}
            className="flex items-end gap-3"
          >
            <Field label="รหัสผ่านของคุณ" hint="ชุดเดิมจะใช้ไม่ได้">
              <Input
                name="password"
                type="password"
                autoComplete="current-password"
                required
              />
            </Field>
            <Button type="submit" variant="secondary">
              สร้างชุดใหม่
            </Button>
          </form>
        )}
      </Card>
    </>
  );
}
