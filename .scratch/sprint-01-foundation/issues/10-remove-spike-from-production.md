# 10: ลบ `spike` ออกจาก production

**What to build:** ไม่เหลือ endpoint หรือข้อมูลทดลองบน production และการลบนี้เป็นการใช้ pipeline จริงกับ migration แบบลบของเก่า

**Blocked by:** 08, 09

**Status:** ready-for-agent

- [ ] ลบโมดูล `spike`, เทสต์ของโมดูลนี้ และ environment variable ที่เกี่ยวข้อง (`SPIKE_*` และ `BLOB_READ_WRITE_TOKEN` ใน `.env.example` และ secret บน Vercel) รวมถึงการลงทะเบียนใน `app.module.ts`
- [ ] ลบสิ่งที่ตั๋ว 09 เพิ่ม: `spike-blob-store.ts`, `spike-blob.controller.ts`, `vercel-spike-blob-store.ts` ใน `src/spike/`, เทสต์ `spike-blob.e2e-spec.ts` กับ `vercel-spike-blob-store.spec.ts`, dependency `@vercel/blob` ใน `apps/api/package.json` (แล้ว `pnpm install` ให้ lockfile ตรง) ส่วน Blob store บน Vercel ให้เจ้าของโปรเจกต์ตัดสินว่าจะเก็บไว้ใช้ต่อหรือลบ (ลบเฉพาะ `BLOB_READ_WRITE_TOKEN` ตามข้อบน)
- [ ] ลบสคริปต์ที่พึ่ง route ของ `spike` เช่น `apps/api/scripts/measure-cold-start.mjs` (ตั๋ว 07), `apps/api/scripts/check-private-blob.mjs` (ตั๋ว 09) และของที่ตั๋ว 08 เพิ่ม (`apps/api/scripts/probe-set-local.mjs`)
- [ ] ค้น `spike` ทั้ง repo (`git grep -i spike`) แล้วเหลือเฉพาะ migration เดิม (`0000_*.sql` และ `_journal.json`), เอกสาร และไฟล์ตั๋ว ไม่เหลือในโค้ด สคริปต์ config คอมเมนต์ใน `schema.ts` หรือเทสต์ของ `database` และ `migrate-production` ซึ่งตอนนี้ใช้ตาราง `spike_shop_rows` ต้องเปลี่ยนไปใช้ตารางที่เทสต์สร้างเอง
- [ ] ลบสิ่งที่ตั๋ว 08 เพิ่ม: `spike-set-local.controller.ts` กับ `spike-set-local.service.ts` ใน `src/spike/`, เทสต์ `spike-set-local.integration-spec.ts`, การ export `PG_POOL` จาก `DatabaseModule`, บรรทัดหมายเหตุเรื่อง `DATABASE_URL` ใน `.env.example` และการ stub `DATABASE_URL` กับเคส `set-local` ใน `spike.e2e-spec.ts`
- [ ] Migration ลบตารางทดลอง โดยเทสต์ RLS ของโมดูล `database` ยังผ่านด้วยตารางที่สร้างเฉพาะในเทสต์
- [ ] การลบผ่าน PR, CI และ pipeline ปกติจนผ่าน smoke test
- [ ] เรียก path ของ `spike` บน production แล้วไม่พบ route
- [ ] `health`, `database` และเทสต์ของทั้งสองยังทำงานต่อได้

## Comments

**สถานะ (2026-12-06): ทำได้เฉพาะขั้นเตรียม ยังไม่ได้ลบ `spike` และยังไม่ติ๊กข้อใด**

ตั๋วนี้ Blocked by 08 และ 09 ซึ่งยังไม่มีผลบน production (ตั๋ว 07, 08, 09 ไม่มีช่องที่ใช้ production ถูกติ๊กเลย เพราะการ deploy ขึ้น Vercel เลื่อนไปหลังจบ Sprint 1) โค้ด `spike` คือเครื่องมือเดียวที่ใช้รันการทดลองเหล่านั้นบน production ได้ การลบตอนนี้จึงต้องกู้คืนจาก git ภายหลัง เจ้าของโปรเจกต์เลือกให้เตรียมงานโดยไม่ลบอะไรที่การทดลองยังต้องใช้

**ทำแล้ว**

- เทสต์ของโมดูล `database` (`shop-transaction.integration-spec.ts`) ไม่พึ่งตารางทดลองอีก: สร้างตาราง `rls_test_shop_rows` เองใน `beforeAll` ด้วย role `postgres` ของ Postgres ในเครื่อง ใส่ RLS, `FORCE` และ policy แบบเดียวกับตาราง Shop แล้วลบตอนจบ เทสต์ที่ตรวจว่าทุกตารางที่มี `shop_id` เปิด RLS และ `FORCE` ยังครอบคลุมตารางนี้
- เทสต์ของ `migrate-production` ไม่ระบุชื่อตารางทดลองอีก: ข้อที่ตรวจว่า migration ผ่านนับแถวใน `drizzle.__drizzle_migrations` เทียบกับจำนวนรายการใน `meta/_journal.json` (ไม่พึ่งตารางใดเลย จึงยังผ่านหลังมี migration ลบตาราง) ส่วนข้อที่ migration ต้องล้ม สร้างตารางที่ migration แรกสร้างไว้ก่อน โดยอ่านชื่อจาก `CREATE TABLE` ในไฟล์ migration แรก ข้อนี้ยังใช้ได้หลังลบ เพราะ migration แรกยังอยู่ในประวัติและยังสร้างตารางนั้น (ข้อนี้ผูกกับไฟล์ migration แรกโดยตรง ถ้าไฟล์นั้นถูกแก้ต้องดูเทสต์นี้ด้วย) เทสต์นี้ยังไม่ได้รันกับ migration `0001` เพราะยังไม่ได้เขียน
- `test:integration` ผ่านทั้ง 36 เทสต์, `tsc` และ `lint` ผ่าน

**ยังไม่ทำ (รอ 07, 08, 09 มีผลบน production แล้วจึงลบ)**

- ลบโมดูล `spike`, เทสต์, สคริปต์ 3 ตัว, dependency `@vercel/blob`, การ export `PG_POOL`, env var และคอมเมนต์ที่กล่าวถึง `spike` ใน `schema.ts`, `database.module.ts`, `README.md`, `scripts/stack.mjs`, `.env.example`
- Migration `0001` ที่ลบตาราง `spike_shop_rows` (ยังไม่เขียน เพราะถ้ารันบน production ก่อนการทดลอง 08 จะทำให้ทดลองต่อไม่ได้)
- ทุกข้อที่ต้องผ่าน PR, CI, pipeline และเรียก production

**ข้อควรรู้:** `git grep -i spike` จะยังพบในโค้ดจนกว่าจะลบจริง ส่วนเทสต์ของ `database` และ `migrate-production` ไม่มีคำว่า `spike` แล้ว ตอนลบจริงต้องรันเทสต์สองไฟล์นี้อีกครั้งหลังเพิ่ม migration `0001` เพื่อยืนยันว่ายังผ่าน
