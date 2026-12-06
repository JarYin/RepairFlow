# 10: ลบ `spike` ออกจาก production

**What to build:** ไม่เหลือ endpoint หรือข้อมูลทดลองบน production และการลบนี้เป็นการใช้ pipeline จริงกับ migration แบบลบของเก่า

**Blocked by:** 08, 09

**Status:** ready-for-agent

- [ ] ลบโมดูล `spike`, เทสต์ของโมดูลนี้ และ environment variable ที่เกี่ยวข้อง (`SPIKE_*` และ `BLOB_READ_WRITE_TOKEN` ใน `.env.example` และ secret บน Vercel) รวมถึงการลงทะเบียนใน `app.module.ts`
- [ ] ลบสคริปต์ที่พึ่ง route ของ `spike` เช่น `apps/api/scripts/measure-cold-start.mjs` (ตั๋ว 07) และของที่ตั๋ว 08 กับ 09 เพิ่ม
- [ ] ค้น `spike` ทั้ง repo (`git grep -i spike`) แล้วเหลือเฉพาะ migration เดิม (`0000_*.sql` และ `_journal.json`), เอกสาร และไฟล์ตั๋ว ไม่เหลือในโค้ด สคริปต์ config คอมเมนต์ใน `schema.ts` หรือเทสต์ของ `database` และ `migrate-production` ซึ่งตอนนี้ใช้ตาราง `spike_shop_rows` ต้องเปลี่ยนไปใช้ตารางที่เทสต์สร้างเอง
- [ ] Migration ลบตารางทดลอง โดยเทสต์ RLS ของโมดูล `database` ยังผ่านด้วยตารางที่สร้างเฉพาะในเทสต์
- [ ] การลบผ่าน PR, CI และ pipeline ปกติจนผ่าน smoke test
- [ ] เรียก path ของ `spike` บน production แล้วไม่พบ route
- [ ] `health`, `database` และเทสต์ของทั้งสองยังทำงานต่อได้
