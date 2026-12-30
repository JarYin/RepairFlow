# 06: Schema ของ platform, role app_platform และ CLI สร้างบัญชี

**Blocked by:** [Sprint 4 PR #13](https://github.com/JarYin/RepairFlow/pull/13)

**Status:** ready-for-human

วางขอบเขตในฐานข้อมูลก่อนมี route ใด เพื่อให้ Platform Admin อ่านข้อมูลงานไม่ได้แม้โค้ดผิด ([ADR-0009](../../../docs/adr/0009-platform-admin-cannot-read-shop-data.md), [ERD](../../../docs/erd.md#การแยกตาราง))

- [ ] migration สร้าง role `app_platform` แบบเดียวกับ `app_tenant` ใน `0000`: `LOGIN NOSUPERUSER NOBYPASSRLS` ไม่มีรหัสผ่าน และหยุดถ้า role ที่มีอยู่ข้าม RLS ได้
- [ ] ตาราง `platform_admins`, `platform_sessions`, `platform_refresh_tokens`, `platform_audit_logs` ตาม [ERD](../../../docs/erd.md#ตาราง-platform-และตารางร่วม) โดย `platform_audit_logs.target_shop_id` ไม่เป็น foreign key และ `app_platform` แก้หรือลบ `platform_audit_logs` ไม่ได้
- [ ] `app_platform` อ่าน `shops` ได้ทุกแถวผ่าน policy ของ role นี้ และ `UPDATE` ได้เฉพาะคอลัมน์ `suspended_at`
- [ ] view `platform_usage_stats` คืนจำนวน User และ Work Order ต่อร้าน เจ้าของคือ Migration role ให้สิทธิ์อ่านเฉพาะ `app_platform`
- [ ] `app_tenant` ไม่มีสิทธิ์ในตารางและ view ของ platform
- [ ] CLI `apps/api/scripts/create-platform-admin.mjs` ใช้ Migration role แบบเดียวกับ [`recover-owner.mjs`](../../../apps/api/scripts/recover-owner.mjs) เก็บเฉพาะ hash ของรหัสผ่าน ไม่รับรหัสผ่านเป็น argument เพราะจะค้างใน shell history และเขียน `platform_audit_logs`
- [ ] เทสต์: `app_platform` มี `rolsuper = false` และ `rolbypassrls = false`
- [ ] เทสต์: อ่านรายชื่อตารางทั้งหมดจากฐานข้อมูล แล้ว `app_platform` ถูกปฏิเสธทุกตารางที่ไม่อยู่ในรายการอนุญาต ตารางใหม่ในอนาคตจึงถูกตรวจด้วย
- [ ] เทสต์: `app_platform` แก้คอลัมน์อื่นของ `shops` ไม่ได้ และตัวเลขใน view ตรงกับข้อมูลของสองร้าน
- [ ] เทสต์ migration กับข้อมูลแบบ production ผ่าน
- [ ] README บอกวิธีตั้งรหัสผ่านของ `app_platform`, ตั้ง `PLATFORM_DATABASE_URL` (pooler) และสร้าง Platform Admin พร้อมเพิ่มใน `.env.example`
- [ ] merge และ deploy

**เจ้าของโปรเจกต์ทำเองหลัง deploy (ต้องเสร็จก่อนใช้ตั๋ว 07 บน production):**

- [ ] ตั้งรหัสผ่านของ `app_platform` ใน Neon และใส่ `PLATFORM_DATABASE_URL` บน Vercel
- [ ] ตรวจบน Neon ว่า view คืนตัวเลขของทุกร้าน เพราะขึ้นกับสิทธิ์ข้าม RLS ของ Migration role ที่นั่น
- [ ] สร้างบัญชี Platform Admin ของตนด้วย CLI

## Comments
