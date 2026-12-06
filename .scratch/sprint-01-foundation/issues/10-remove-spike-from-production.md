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
