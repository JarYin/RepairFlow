# 06: Schema ของ platform, role app_platform และ CLI สร้างบัญชี

**Blocked by:** [Sprint 4 PR #13](https://github.com/JarYin/RepairFlow/pull/13)

**Status:** ready-for-human

วางขอบเขตในฐานข้อมูลก่อนมี route ใด เพื่อให้ Platform Admin อ่านข้อมูลงานไม่ได้แม้โค้ดผิด ([ADR-0009](../../../docs/adr/0009-platform-admin-cannot-read-shop-data.md), [ERD](../../../docs/erd.md#การแยกตาราง))

- [x] migration สร้าง role `app_platform` แบบเดียวกับ `app_tenant` ใน `0000`: `LOGIN NOSUPERUSER NOBYPASSRLS` ไม่มีรหัสผ่าน และหยุดถ้า role ที่มีอยู่ข้าม RLS ได้
- [x] ตาราง `platform_admins`, `platform_sessions`, `platform_refresh_tokens`, `platform_audit_logs` ตาม [ERD](../../../docs/erd.md#ตาราง-platform-และตารางร่วม) โดย `platform_audit_logs.target_shop_id` ไม่เป็น foreign key และ `app_platform` แก้หรือลบ `platform_audit_logs` ไม่ได้
- [x] `app_platform` อ่าน `shops` ได้ทุกแถวผ่าน policy ของ role นี้ และ `UPDATE` ได้เฉพาะคอลัมน์ `suspended_at`
- [x] view `platform_usage_stats` คืนจำนวน User และ Work Order ต่อร้าน เจ้าของคือ Migration role ให้สิทธิ์อ่านเฉพาะ `app_platform`
- [x] `app_tenant` ไม่มีสิทธิ์ในตารางและ view ของ platform
- [x] CLI `apps/api/scripts/create-platform-admin.mjs` ใช้ Migration role แบบเดียวกับ [`recover-owner.mjs`](../../../apps/api/scripts/recover-owner.mjs) เก็บเฉพาะ hash ของรหัสผ่าน ไม่รับรหัสผ่านเป็น argument เพราะจะค้างใน shell history และเขียน `platform_audit_logs`
- [x] เทสต์: `app_platform` มี `rolsuper = false` และ `rolbypassrls = false`
- [x] เทสต์: อ่านรายชื่อตารางทั้งหมดจากฐานข้อมูล แล้ว `app_platform` ถูกปฏิเสธทุกตารางที่ไม่อยู่ในรายการอนุญาต ตารางใหม่ในอนาคตจึงถูกตรวจด้วย
- [x] เทสต์: `app_platform` แก้คอลัมน์อื่นของ `shops` ไม่ได้ และตัวเลขใน view ตรงกับข้อมูลของสองร้าน
- [x] เทสต์ migration กับข้อมูลแบบ production ผ่าน
- [x] README บอกวิธีตั้งรหัสผ่านของ `app_platform`, ตั้ง `PLATFORM_DATABASE_URL` (pooler) และสร้าง Platform Admin พร้อมเพิ่มใน `.env.example`
- [ ] merge และ deploy

**เจ้าของโปรเจกต์ทำเองหลัง deploy (ต้องเสร็จก่อนใช้ตั๋ว 07 บน production):**

- [ ] ตั้งรหัสผ่านของ `app_platform` ใน Neon และใส่ `PLATFORM_DATABASE_URL` บน Vercel
- [ ] ตรวจบน Neon ว่า view คืนตัวเลขของทุกร้าน เพราะขึ้นกับสิทธิ์ข้าม RLS ของ Migration role ที่นั่น
- [ ] สร้างบัญชี Platform Admin ของตนด้วย CLI

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (31 ธ.ค. 2569): [`platform-schema.integration-spec.ts`](../../../apps/api/test/platform-schema.integration-spec.ts) (9 เทสต์), [`create-platform-admin.integration-spec.ts`](../../../apps/api/test/create-platform-admin.integration-spec.ts) (6), เทสต์ migration ทับข้อมูลเดิมหนึ่งข้อใน [`migrate-production.integration-spec.ts`](../../../apps/api/test/migrate-production.integration-spec.ts), integration ทั้งชุด (916) ด้วย `--testTimeout=60000 --hookTimeout=60000` เพราะเครื่องมีงานอื่นรันอยู่, unit (contracts 6, API 118), API e2e (34), lint, depcruise และ build (`next build` หยุดครั้งแรกด้วยคำเตือน advisory ของ Next.js รันซ้ำแล้วผ่าน ไม่ได้อัปเกรด) ไม่ได้รัน Playwright และ build image ของ API ยังไม่ได้ merge หรือ deploy และยังไม่ได้แตะ Neon

สิ่งที่สร้าง:

- migration `0007_platform_schema_and_role`: role `app_platform`, ตาราง platform 4 ตาราง, view `platform_usage_stats` (`shop_id`, `user_count`, `work_order_count`), policy 2 ข้อบน `shops` และ grant ของ `app_platform` เป็นการเพิ่มอย่างเดียว โค้ดเดิมรันบน schema ใหม่ได้
- CLI `apps/api/scripts/create-platform-admin.mjs`: import `hashPassword` จาก `src/users/secrets.ts` ตรง ๆ (Node 24 อ่าน TypeScript ได้) และกติกาชื่อกับรหัสผ่านจาก `@repairflow/contracts` เพื่อไม่คัดลอก [ตั๋ว 07](07-platform-login.md) จะย้ายไฟล์นี้ออกนอกโมดูล ต้องแก้ path ใน CLI ด้วย (เทสต์จะล้มถ้าลืม)
- README, `.env.example` (`PLATFORM_DATABASE_URL`) และ ERD (`platform_audit_logs.platform_admin_id` เป็น null ได้)
- แก้ [`tenancy.integration-spec.ts`](../../../apps/api/test/tenancy.integration-spec.ts) ให้ข้าม `platform_usage_stats` ในรายการตารางที่มี `shop_id` (ก่อนแก้ล้ม 1 ข้อ)

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- `app_platform` ได้สิทธิ์เท่าที่ตั๋ว 07 และ 08 ต้องใช้: `platform_admins` อ่าน และแก้แค่ `failed_login_count`, `locked_until` (สร้างบัญชี เปลี่ยนรหัสผ่าน หรือเลิก `is_read_only` ไม่ได้), `platform_sessions` อ่าน เพิ่ม และแก้แค่ `revoked_at`, `platform_refresh_tokens` อ่าน เพิ่ม และแก้แค่ `used_at`, ไม่มี `DELETE` ที่ใดเลย
- `SELECT` บน `shops` ให้ทั้งตาราง ไม่จำกัดคอลัมน์ เพราะตารางไม่มีความลับหรือข้อมูลของ Customer ส่วน `UPDATE` จำกัดที่ `suspended_at`
- `platform_audit_logs.platform_admin_id` เป็น null เมื่อ CLI เป็นผู้ทำ แบบเดียวกับ `recover-owner` ส่วน id กับชื่อของบัญชีใหม่อยู่ใน `details` (`platformAdminId`, `loginId`) [ตั๋ว 08](08-platform-shops-api.md) ต้องแสดงแถวที่ไม่มีผู้ทำได้
- ชื่อผู้ใช้เก็บเป็นตัวพิมพ์เล็ก ตั๋ว 07 ต้องแปลงตอนล็อกอินด้วย `loginIdSchema` เหมือนกัน
- `user_count` นับ User ทุกบทบาทและทุกสถานะ รวม Customer, ที่ถูกปิด และที่ยังไม่รับคำเชิญ
- view นับข้ามร้านได้เพราะ Migration role มี `BYPASSRLS` ตามที่ ERD และตั๋วกำหนด ไม่ได้เพิ่ม policy ให้ Migration role บน `users` และ `work_orders` ถ้าการตรวจบน Neon ได้ 0 ให้เพิ่ม policy `FOR SELECT TO CURRENT_USER USING (true)` สองตารางนั้นด้วย migration ใหม่ (แบบเดียวกับ `owner_lookup` บน `shops`)
- CLI ไม่มีตัวเลือกสร้างบัญชีอ่านอย่างเดียว บัญชีเดโมอยู่ใน Sprint 6

การเห็น red: เขียนเทสต์ก่อน migration และ CLI รันแล้ว `platform-schema` ล้มทั้งไฟล์ (`role "app_platform" does not exist`), CLI ล้ม 6 จาก 6 และเทสต์ migration ใหม่ล้ม (ยังไม่มีไฟล์ migration) เพราะส่วนใหญ่ล้มเพราะของยังไม่มี จึงลองให้สิทธิ์เกินในฐานเทสต์หลังผ่านแล้ว: `SELECT (name)` บน `customers`, `UPDATE (name)` บน `shops`, `DELETE` บน Audit Log และ `SELECT` บน view ให้ `app_tenant` ล้ม 5 ข้อ, ตารางใหม่ที่ `GRANT` ให้ `PUBLIC` กับ function `SECURITY DEFINER` ใหม่ล้ม 3 ข้อ แล้วคืนค่าและผ่านครบ

ตรวจบน Postgres ว่างที่สร้างใช้ครั้งเดียว: migrate ด้วย role ที่ไม่ใช่ superuser สร้าง `app_platform` ได้แบบไม่มีรหัสผ่าน (`rolsuper`, `rolbypassrls` เป็น false) และ role นั้นตั้งรหัสผ่านให้ได้ ถ้ามี `app_platform` ที่มี `BYPASSRLS` อยู่ก่อน migration หยุดและไม่เหลือตาราง

จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ:

- view เป็นแบบที่ Postgres เขียนผ่านได้ (`DELETE` จะลบ `shops` ด้วยสิทธิ์เจ้าของ) จึงให้ `SELECT` อย่างเดียว เขียนเหตุผลใน migration และมีเทสต์เทียบสิทธิ์ทั้งหมดแบบตรงตัว
- CLI ตอนแรกกด Ctrl+C แล้วยังถามรหัสผ่านรอบสองต่อ แก้ให้หยุดทันที
- เทสต์ migration กับข้อมูลเดิมต้องใช้ role ทดสอบใหม่ `repairflow_test_neon_migrator` (ไม่ใช่ superuser แต่มี `BYPASSRLS` เหมือน Neon) ใน Postgres ในเครื่องและ CI เพราะ role ทดสอบเดิมไม่มีสิทธิ์นี้ view จะนับได้ 0

ที่ยังไม่ได้เทสต์:

- การซ่อนรหัสผ่านบน terminal จริง เทสต์ส่งรหัสผ่านทาง pipe และลองทาง terminal ได้แค่แบบจำลอง `isTTY`
- สิทธิ์ของ role และ view บน Neon จริง

**ขั้นตอนของเจ้าของโปรเจกต์หลัง merge และ deploy ผ่าน** (รายละเอียดใน [README](../../../README.md#ฐานข้อมูลบน-neon)):

1. Neon Console → SQL Editor เลือก Migration role (ตัวเดียวกับใน `MIGRATION_DATABASE_URL`) และฐานข้อมูลของ production รัน `ALTER ROLE app_platform PASSWORD '<รหัสสุ่ม เช่นผลของ openssl rand -hex 32>';` ห้ามสร้าง role นี้ใน Console
2. Neon Console → Connect เลือก role `app_platform` **เปิด** Connection pooling แล้วคัดลอก connection string
3. Vercel → โปรเจกต์ → Settings → Environment Variables เพิ่ม `PLATFORM_DATABASE_URL` = ค่าจากข้อ 2 เฉพาะ Production (มีผลเมื่อ deploy ครั้งถัดไป ตอนนี้ยังไม่มีโค้ดอ่านจนกว่าตั๋ว 07)
4. SQL Editor ด้วย Migration role รันสองคำสั่งนี้ ตัวเลขต้องเท่ากันและไม่เป็น 0:
   - `SELECT sum(user_count), sum(work_order_count) FROM platform_usage_stats;`
   - `SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM work_orders);`
5. จากเครื่องของตน หลัง `pnpm install` บน `main` ล่าสุด ใน PowerShell:
   - `$env:MIGRATION_DATABASE_URL = '<connection แบบตรง ไม่มี -pooler>'`
   - `node apps/api/scripts/create-platform-admin.mjs <login-id>` แล้วพิมพ์รหัสผ่านสองครั้ง
   - `Remove-Item Env:MIGRATION_DATABASE_URL`
