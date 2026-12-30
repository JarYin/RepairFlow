# RepairFlow

ระบบจัดการงานซ่อมสำหรับร้านซ่อม เป็น monorepo ที่มี API (NestJS) ใน `apps/api`, Web (Next.js) ใน `apps/web` และ contract ร่วมใน `packages/contracts` รายละเอียดอยู่ใน [docs/architecture.md](docs/architecture.md)

## รันในเครื่อง

`pnpm stack:up` เปิด API (พอร์ต 4000) กับ Web (พอร์ต 3000) ในพื้นหลังและคืนค่าเมื่อ `http://localhost:3000/api/health` ตอบต่อเนื่อง โดยจะปิด process ที่ถือพอร์ตสองพอร์ตนี้อยู่ก่อน ส่วน `pnpm stack:down` ปิดทั้งคู่ log อยู่ที่ `.stack/` API รันโดยไม่มี `--watch` จึงต้องสั่ง `stack:up` ใหม่หลังแก้โค้ด และทดสอบบน Windows เท่านั้น ตัวแปรที่ตั้งตอนรัน `stack:up` ส่งต่อถึงทั้งสองแอป เช่น `SPIKE_ENABLED=true SPIKE_SECRET=x pnpm stack:up` ต้องรัน `pnpm db:up` และ `pnpm db:migrate` ก่อน ส่วน `DATABASE_URL`, `JWT_SECRET` และ `WEB_ORIGIN` ที่ `stack:up` ใส่ให้เป็นค่าสำหรับในเครื่องเท่านั้น ถ้ารันด้วย `pnpm dev` ต้องตั้งเอง ดู [`.env.example`](.env.example)

รูปภาพในเครื่องและใน CI เก็บในโฟลเดอร์ชั่วคราวของระบบ จึงไม่ต้องมี Blob token

## Deploy

เมื่อ merge เข้า `main` workflow [`deploy.yml`](.github/workflows/deploy.yml) จะ migrate ฐานข้อมูล Neon, deploy (ครั้งเดียว ได้ทั้ง API และ Web) แล้วรัน smoke test บนโดเมน production ตามลำดับ ถ้าขั้นใดล้มเหลวจะไม่ทำขั้นถัดไป และ GitHub จะแจ้งเตือนว่า workflow ล้มเหลว

> workflow นี้รันจริงบน production แล้ว การตั้งค่าด้านล่างใช้เมื่อต้องตั้งใหม่ ส่วน [Rollback](#rollback-ด้วยมือ) ยังไม่เคยซ้อม

### โปรเจกต์บน Vercel

สร้างโปรเจกต์เดียว ซึ่งรันสอง service คือ `api` (NestJS) และ `web` (Next.js) ตั้งค่าใน Settings ของโปรเจกต์:

| การตั้งค่า | ค่า |
|---|---|
| Root Directory | root ของ repo (เว้นว่าง) เพราะ [`vercel.json`](vercel.json) อยู่ที่นั่น |
| Framework Preset | **Services** ถ้า dashboard ให้เลือก (บริการนี้ยัง Beta) |
| Git | ไม่เชื่อม repo |
| Deployment Protection | โดเมน production ต้องเปิดได้โดยไม่ล็อกอิน |

Service, การ route, framework, คำสั่ง install และ build อยู่ใน [`vercel.json`](vercel.json) ที่ root: `/api/*` ไปที่ service `api` ส่วนทุกพาธอื่นไปที่ `web` ทั้งสองอยู่บนโดเมนเดียวกัน ไม่มี binding เพราะ service ไม่เรียกกันฝั่งเซิร์ฟเวอร์ ส่วนรุ่น Node อยู่ใน `engines` ของ `package.json` ไฟล์ `vercel.json` ปิด deployment จาก Git ไว้แล้วเผื่อมีการเชื่อม repo ภายหลัง จึงไม่มีทั้ง auto-deploy และ Preview Deployment จากการ push

**ข้อควรรู้เรื่อง API บน Vercel (ลองจริงแล้ว):** service `api` ตั้ง `buildCommand` เป็นคำสั่งที่ไม่ทำอะไร เพื่อให้ Vercel bundle จาก `src/main.ts` เอง ถ้าตั้งเป็น `nest build` Vercel จะเอาเนื้อหา `dist/` ไปวางที่รากของ function แต่ไม่พา `node_modules` ตามไป (ผังไฟล์ไม่ตรงกันใน monorepo) function จึงล้มด้วย `Cannot find package '@nestjs/core'` และ `src/main.ts` ต้องเรียก `void bootstrap()` ไม่ใช่ `await bootstrap()` ระดับบนสุด ไม่งั้น Vercel รอ server ไม่เจอและตอบ `INTERNAL_FUNCTION_INVOCATION_FAILED` ส่วน typecheck และ build จริงของ API ทำใน CI และ Dockerfile ไม่ได้ทำบน Vercel

Environment variable ของ Vercel เป็นของโปรเจกต์ ทั้งสอง service จึงเห็นชุดเดียวกัน ตั้งใน Production เท่านั้น:

| ชื่อ | ค่า | ถ้าไม่ตั้ง |
|---|---|---|
| `DATABASE_URL` | pooler ของ Neon ด้วย `app_tenant` เท่านั้น ดู[ฐานข้อมูลบน Neon](#ฐานข้อมูลบน-neon) | API ไม่สตาร์ต ถ้าใส่ role ที่มี `BYPASSRLS` เช่น `neondb_owner` API จะปฏิเสธการทำงานกับข้อมูลร้านทุกคำขอ |
| `PLATFORM_DATABASE_URL` | pooler ของ Neon ด้วย `app_platform` เท่านั้น ดู[ฐานข้อมูลบน Neon](#ฐานข้อมูลบน-neon) | ส่วนของร้านทำงานปกติ ส่วน route ของ Platform Admin (ตั๋ว 07 ของ Sprint 5 ยังไม่ได้สร้าง) จะตอบ 503 |
| `JWT_SECRET` | สุ่มอย่างน้อย 32 ตัว เช่น `openssl rand -base64 48` | API ไม่สตาร์ต |
| `WEB_ORIGIN` | โดเมน production เช่น `https://<project>.vercel.app` | API ไม่สตาร์ต ถ้าผิด คำขอที่แก้ข้อมูลถูกปฏิเสธด้วย `BAD_ORIGIN` |
| `BLOB_STORE_ID` หรือ `BLOB_READ_WRITE_TOKEN` | Blob store แบบ private ที่ผูกกับโปรเจกต์ (Vercel ใส่ `BLOB_STORE_ID` ให้เองตอนผูก) | อัปโหลดรูปไม่ได้ ส่วนอื่นทำงานปกติ |

### GitHub Environment `production`

สร้าง Environment ชื่อ `production` และจำกัด deployment branch ให้เป็น `main` เท่านั้น

| ชนิด | ชื่อ | ค่า |
|---|---|---|
| Secret | `VERCEL_TOKEN` | token ของบัญชี Vercel |
| Secret | `MIGRATION_DATABASE_URL` | connection แบบตรง (host ไม่มี `-pooler`) ของ Migration role บน Neon ดูหัวข้อ [ฐานข้อมูลบน Neon](#ฐานข้อมูลบน-neon) |
| Variable | `VERCEL_ORG_ID` | ID ของบัญชีหรือทีมบน Vercel |
| Variable | `VERCEL_PROJECT_ID` | Project ID ของโปรเจกต์ Vercel |
| Variable | `PRODUCTION_ORIGIN` | โดเมน production เช่น `https://<project>.vercel.app` ห้ามใช้ URL ของ deployment แต่ละครั้ง |

ไม่ต้องตั้ง `API_ORIGIN` บน Vercel: `next.config.ts` ไม่เพิ่ม rewrite เมื่อไม่มีค่านี้ และ `vercel.json` เป็นผู้ส่ง `/api/*` ไปที่ API ตัวแปรนี้ใช้เฉพาะนอก Vercel (Playwright, `next build` ในเครื่อง) ปุ่ม Redeploy บน dashboard จึงใช้ได้ตามปกติ

หมายเหตุสำหรับคนที่ย้ายมาจากสองโปรเจกต์เดิม: ลบ Variable `VERCEL_API_PROJECT_ID`, `VERCEL_WEB_PROJECT_ID`, `API_PRODUCTION_ORIGIN`, `WEB_PRODUCTION_ORIGIN` ออกได้ และย้ายตัวแปร `DATABASE_URL` (กับ `BLOB_READ_WRITE_TOKEN` ถ้าใช้) ไปไว้ในโปรเจกต์ใหม่

### รัน smoke test เอง

```bash
SMOKE_BASE_URL=https://<web>.vercel.app pnpm test:smoke
```

## ฐานข้อมูลบน Neon

> ยังไม่เคย migrate Neon จริง ทุกข้อด้านล่างที่เกี่ยวกับสิทธิ์ของ role บน Neon เขียนจากเอกสาร และต้องยืนยันตอนรัน workflow ครั้งแรก

ขั้น `Migrate the database` ของ workflow รันก่อน deploy ทุกครั้ง ผ่านสคริปต์ [`migrate-production.mjs`](apps/api/scripts/migrate-production.mjs) ถ้า migration ล้มเหลว ขั้นถัดไปจะไม่รัน production จึงยังเป็นโค้ดเวอร์ชันเดิม สคริปต์ปฏิเสธ (ก่อนต่อฐานข้อมูล) เมื่อ `MIGRATION_DATABASE_URL` ว่าง ไม่ใช่ URL หรือชี้ไปที่ pooler และไม่เคยแสดง URL ในข้อความ เพราะ URL มีรหัสผ่าน

ใช้ role สามตัวที่ทำหน้าที่ต่างกัน:

| Role | ใช้ทำอะไร | Connection | เก็บไว้ที่ |
|---|---|---|---|
| Migration role | migrate ใน workflow เท่านั้น | แบบตรง (host ไม่มี `-pooler`) | Secret `MIGRATION_DATABASE_URL` ของ Environment `production` |
| `app_tenant` | API ของร้าน ต้องไม่มี `BYPASSRLS` | ผ่าน pooler (host มี `-pooler`) | ตัวแปร `DATABASE_URL` ของโปรเจกต์บน Vercel (Production เท่านั้น) |
| `app_platform` | API ของ Platform Admin เข้าถึงได้เฉพาะตาราง platform, `shops` และตัวเลขรวม ([ADR-0009](docs/adr/0009-platform-admin-cannot-read-shop-data.md)) | ผ่าน pooler | ตัวแปร `PLATFORM_DATABASE_URL` ของโปรเจกต์บน Vercel (Production เท่านั้น) |

ขั้นตอนตั้งค่าครั้งแรก (เจ้าของโปรเจกต์ทำเอง เพราะรหัสผ่านห้ามอยู่ใน repo):

1. สร้างโปรเจกต์ Neon รุ่น Postgres 18 ให้ตรงกับ `compose.yaml`
2. สร้าง Migration role และตั้งรหัสผ่านใน Neon Console คัดลอก connection string แบบ **ไม่เปิด** Connection pooling ไปเก็บเป็น Secret `MIGRATION_DATABASE_URL`
3. **ห้ามสร้าง `app_tenant` ใน Console** role ที่สร้างจาก Console มี `BYPASSRLS` migration แรกจะสร้าง `app_tenant` เองแบบไม่มีรหัสผ่าน และจะล้มเหลวโดยตั้งใจถ้ามี role นี้อยู่แล้วและมี `BYPASSRLS` หรือเป็น superuser
4. หลัง migration แรกผ่าน ตั้งรหัสผ่านของ `app_tenant` ด้วย `ALTER ROLE app_tenant PASSWORD '...'` ใน SQL Editor แล้วนำ connection string แบบ **เปิด** Connection pooling ไปตั้งเป็น `DATABASE_URL` ในโปรเจกต์บน Vercel

ยังไม่ได้ยืนยัน: Migration role ที่สร้างจาก Console สร้าง role ใหม่ (`CREATE ROLE`) และตั้งรหัสผ่านให้ `app_tenant` ได้หรือไม่ ถ้าไม่ได้ ต้องเลือก role อื่นของ Neon ที่ทำได้

ตั้งค่า `app_platform` (ทำหลัง migration `platform_schema_and_role` ขึ้น production):

1. **ห้ามสร้าง `app_platform` ใน Console** ด้วยเหตุผลเดียวกับ `app_tenant` migration สร้างให้เองแบบไม่มีรหัสผ่าน และจะล้มเหลวถ้ามี role นี้อยู่แล้วและมี `BYPASSRLS` หรือเป็น superuser
2. ใน SQL Editor ของ Neon เลือก Migration role (ผู้สร้าง `app_platform`) แล้วรัน `ALTER ROLE app_platform PASSWORD '...'` ด้วยรหัสผ่านสุ่มที่ไม่ซ้ำกับ role อื่น เช่นผลของ `openssl rand -hex 32`
3. นำ connection string ของ `app_platform` แบบ **เปิด** Connection pooling ไปตั้งเป็น `PLATFORM_DATABASE_URL` ใน Settings → Environment Variables ของโปรเจกต์บน Vercel เฉพาะ Production ค่านี้มีผลเมื่อ deploy ครั้งถัดไป
4. ตรวจว่า view นับครบทุกร้าน โดยรันใน SQL Editor ด้วย Migration role: `SELECT sum(user_count), sum(work_order_count) FROM platform_usage_stats;` ต้องเท่ากับ `SELECT (SELECT count(*) FROM users), (SELECT count(*) FROM work_orders);` view นับข้ามร้านได้เพราะเจ้าของ view คือ Migration role ที่มี `BYPASSRLS` ถ้าได้ 0 ทั้งที่มีข้อมูล แปลว่า role ที่ migrate ไม่มีสิทธิ์นี้
5. สร้างบัญชี [Platform Admin](#สร้างบัญชี-platform-admin)

### กติกาของ migration

- **ต้องเข้ากันได้กับโค้ดเวอร์ชันก่อนหน้า** เพราะมีสองช่วงที่โค้ดเก่ารันบน schema ใหม่: ระหว่างที่ migrate เสร็จแล้วแต่ API ยังไม่ deploy และหลัง Rollback ซึ่งย้อนเฉพาะโค้ด ดังนั้นทำเป็นสองรอบ: PR แรกเพิ่ม (ตาราง คอลัมน์ที่เป็น nullable หรือมีค่าเริ่มต้น) แล้วโค้ดค่อยเปลี่ยนไปใช้ ส่วน PR ถัดไปจึงลบของเก่าที่ไม่มีโค้ดไหนใช้แล้ว ห้ามเปลี่ยนชื่อหรือลบสิ่งที่โค้ดเวอร์ชันก่อนหน้ายังใช้อยู่ใน PR เดียวกับที่เปลี่ยนโค้ด
- **ไม่มี down migration** ถ้าพลาดให้เขียน migration ใหม่เพื่อแก้ไปข้างหน้า ห้ามแก้ไฟล์ migration ที่เคยรันแล้ว
- **รันซ้ำได้โดยไม่พัง** Drizzle จดสิ่งที่รันแล้วไว้ในตาราง `drizzle.__drizzle_migrations` รอบที่ไม่มีอะไรใหม่จบด้วย exit code 0 และ migration ที่ล้มเหลวจะถูก rollback ทั้งหมดในรอบนั้น จึงไม่ทิ้ง schema ครึ่งเดียว เพราะ Drizzle รันทุกไฟล์ที่ค้างอยู่ใน transaction เดียว ห้ามใช้คำสั่งที่รันใน transaction ไม่ได้ เช่น `CREATE INDEX CONCURRENTLY`
- **ลำดับของไฟล์ migration ต้องใหม่กว่าไฟล์ล่าสุดที่ merge แล้วเสมอ** Drizzle ตัดสินว่าไฟล์ใดค้างอยู่จากเวลาใน `meta/_journal.json` เทียบกับเวลาของ migration ล่าสุดที่รันแล้ว ไฟล์ที่เวลาเก่ากว่าจะถูกข้ามโดยไม่มี error ถ้า branch สองสาย generate migration แล้ว merge ไม่เรียงตามเวลา ให้ generate ใหม่หลัง rebase ก่อน merge
- **ใช้ connection แบบตรงเท่านั้น** pooler ของ Neon ใช้โหมด transaction ซึ่งไม่เหมาะกับเครื่องมือ migrate

ลองรันสคริปต์กับ Postgres ในเครื่องได้ (ต้องเปิด `pnpm db:up` ก่อน): `MIGRATION_DATABASE_URL=postgres://postgres@127.0.0.1:5432/repairflow pnpm --filter api db:migrate:production` เทสต์ของสคริปต์อยู่ที่ [`migrate-production.integration-spec.ts`](apps/api/test/migrate-production.integration-spec.ts) และรันใน CI ทุก PR

## กู้บัญชี Owner

ใช้เมื่อ Owner ลืมรหัสผ่านและทำ recovery codes หาย ตรวจให้แน่ใจก่อนว่าคนที่ขอเป็นเจ้าของร้านจริง

```bash
MIGRATION_DATABASE_URL=... node apps/api/scripts/recover-owner.mjs <shop-slug> <login-id>
```

สคริปต์พิมพ์ path ของลิงก์ reset ที่ใช้ได้ครั้งเดียวภายใน 24 ชั่วโมง ต่อท้ายโดเมนของ Web แล้วส่งให้ Owner และบันทึก Audit Log ของร้านด้วย `user.recovered_by_operator` ต้องใช้ role ที่มี `BYPASSRLS`

## สร้างบัญชี Platform Admin

บัญชีสร้างผ่าน CLI เท่านั้น ([ADR-0009](docs/adr/0009-platform-admin-cannot-read-shop-data.md)) รันจากเครื่องของเจ้าของโปรเจกต์หลัง `pnpm install` โดย `MIGRATION_DATABASE_URL` เป็น connection แบบตรงของ Migration role:

```bash
MIGRATION_DATABASE_URL=... node apps/api/scripts/create-platform-admin.mjs <login-id>
```

PowerShell:

```powershell
$env:MIGRATION_DATABASE_URL = '...'
node apps/api/scripts/create-platform-admin.mjs <login-id>
Remove-Item Env:MIGRATION_DATABASE_URL
```

สคริปต์ถามรหัสผ่านสองครั้งโดยไม่แสดงตัวอักษร และไม่รับรหัสผ่านเป็น argument เพราะจะค้างใน shell history (กติกาเดียวกับ User ของร้าน: ชื่อ 3–64 ตัว ไม่สนตัวพิมพ์ใหญ่เล็ก รหัสผ่าน 10–128 ตัว) เก็บเฉพาะ hash และบันทึก Audit Log ฝั่ง platform ด้วย `platform_admin.created_by_operator` ยังไม่มีคำสั่งเปลี่ยนรหัสผ่านหรือลบบัญชี

ถ้าตัวอักษรยังแสดงตอนพิมพ์รหัสผ่าน (พบได้ใน terminal บางตัว เช่น Git Bash แบบ mintty) ให้กด Ctrl+C แล้วรันใน PowerShell

## Rollback ด้วยมือ

> **ยังไม่เคยลองทำจริงบน production** ขั้นตอนนี้เขียนจากเอกสารของ Vercel ต้องซ้อมและแก้ให้ตรงกับที่เกิดขึ้นจริงก่อนจึงจะเชื่อถือได้

Rollback ย้อนเฉพาะโค้ด ไม่ย้อนฐานข้อมูล ทุก migration ต้องเข้ากันได้กับโค้ดเวอร์ชันก่อนหน้าอยู่แล้ว และถ้าข้อมูลพลาดให้เขียน migration ใหม่เพื่อแก้ไปข้างหน้า

1. ดูว่า workflow ล้มที่ขั้นใด เมื่อเหลือโปรเจกต์เดียว การย้อนครั้งเดียวย้อนทั้ง API และ Web พร้อมกัน ไม่ต้องกังวลเรื่องลำดับ
2. เปิดโปรเจกต์บน Vercel กด **Instant Rollback** ที่ช่อง Production Deployment เลือก deployment ก่อนหน้า แล้วกด **Confirm Rollback** แผน Hobby ย้อนได้เฉพาะ deployment ก่อนหน้าเท่านั้น
3. ตรวจผลด้วย smoke test ตามคำสั่งด้านบน
4. แก้โค้ดผ่าน PR ตามปกติแล้ว merge

**สิ่งที่ต้องทำหลัง merge ตัวแก้:** หลัง rollback Vercel จะปิดการย้ายโดเมน production ไป deployment ใหม่โดยอัตโนมัติ ตัวแก้จึงอาจยังไม่ขึ้น production และ smoke test อาจผ่านเพราะยังทดสอบของเก่าอยู่ ให้เปิดโปรเจกต์ที่ย้อนไว้ กด **Undo Rollback** เลือก deployment ของตัวแก้ แล้วกด **Confirm** จากนั้นรัน smoke test อีกครั้ง

ใช้ CLI แทน dashboard ได้โดยรันจาก root ของ repo ด้วยรุ่นเดียวกับ `VERCEL_CLI_VERSION` ใน workflow และตั้ง `VERCEL_TOKEN`, `VERCEL_ORG_ID` กับ `VERCEL_PROJECT_ID` ก่อน:

```bash
npx --yes vercel@65.9.0 list --environment production  # หา URL ของ deployment
npx --yes vercel@65.9.0 rollback <deployment-url>      # ย้อนไป deployment ก่อนหน้า
npx --yes vercel@65.9.0 promote <deployment-url>       # เทียบเท่า Undo Rollback
```

อ้างอิง: [Instant Rollback](https://vercel.com/docs/instant-rollback)
