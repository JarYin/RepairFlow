# 06: Migrate Neon ก่อน deploy

**What to build:** Pipeline migrate ฐานข้อมูล Neon ก่อนโค้ดใหม่ขึ้นเสมอ และหยุดทันทีถ้า migrate ล้มเหลว เพื่อไม่ให้โค้ดใหม่ทำงานบน schema เก่า

**Blocked by:** 04, 05

**Status:** ready-for-human

ต้องการบัญชี Neon และรหัสผ่านของ role จากเจ้าของโปรเจกต์ โดยตั้งรหัสผ่านใน Neon Console และห้ามอยู่ใน repo

- [ ] Pipeline ทำตามลำดับ migrate, deploy API, deploy Web และ smoke test
- [ ] Migrate ด้วย connection แบบตรงและ Migration role ซึ่งเก็บเป็น secret ของ Environment `production`
- [ ] API บน production เชื่อม Neon ผ่าน pooler ด้วย `app_tenant`
- [ ] มี PR ทดลองที่ migration ล้มเหลวแล้วไม่มีการ deploy
- [ ] Migration ที่รันซ้ำไม่ทำให้ pipeline พัง
- [x] มีกติกาใน README ว่า migration ต้องเข้ากันได้กับโค้ดเวอร์ชันก่อนหน้า และไม่มี down migration

## Comments

**การตัดสินใจของเจ้าของโปรเจกต์ (2026-12-06):** ยังไม่มีบัญชี Neon และเลื่อน deploy ไปหลัง Sprint 1 (ดูตั๋ว 04) จึงพิสูจน์ด้วย Postgres ใน Docker ก่อน โดยใช้ Migration role ที่ไม่ใช่ superuser แทน Neon

**สถานะ:** โค้ดและ config เสร็จเท่าที่ทำได้โดยไม่มี Neon ยังไม่เคยรัน workflow และยังไม่เคย migrate Neon จริง จึงติ๊กเฉพาะข้อที่พิสูจน์ได้ครบ

**สิ่งที่ทำแล้ว:**

- `apps/api/scripts/migrate-production.mjs` และสคริปต์ `db:migrate:production`: ห่อ `drizzle-kit migrate` โดยปฏิเสธเมื่อ `MIGRATION_DATABASE_URL` ว่าง ไม่ใช่ URL หรือ host มี `-pooler` เหตุผลข้อแรกคือ `drizzle.config.ts` ถอยไปใช้ Postgres ในเครื่องเมื่อค่าว่าง ซึ่งใน pipeline ควรล้มเหลวมากกว่า migrate ฐานข้อมูลอื่นเงียบ ๆ ข้อความไม่แสดง URL
- `.github/workflows/deploy.yml`: ลำดับคือตรวจค่า, ติดตั้ง Vercel CLI, ติดตั้ง dependency ของ API, migrate, `git clean -fdx`, deploy API, deploy Web, smoke test เพิ่ม `MIGRATION_DATABASE_URL` ในขั้นตรวจค่า โดย secret ไปถึงขั้นตรวจค่า (ตรวจแค่ว่าไม่ว่าง) และขั้น migrate ส่วนขั้นติดตั้ง dependency ไม่เห็น secret
- `README.md`: หัวข้อ "ฐานข้อมูลบน Neon" (role สองตัว, ขั้นตั้งค่าครั้งแรก, กติกา migration) และแถว secret ใหม่
- `apps/api/test/migrate-production.integration-spec.ts`: 7 เทสต์ รันใน CI ทุก PR กับ Postgres ใน container

**สิ่งที่ตรวจในเครื่องแล้ว (ไม่ใช่หลักฐานของ Neon):**

- ฐานข้อมูลใหม่ + role ที่ไม่ใช่ superuser (`CREATEROLE` และเป็นเจ้าของฐานข้อมูล): migrate ผ่าน, `app_tenant` เป็น `rolsuper = false` และ `rolbypassrls = false`, ตารางทดลองถูกสร้าง
- รันซ้ำเมื่อไม่มีอะไรใหม่: exit code 0
- migration ที่ล้มเหลว (ตารางที่ migration จะสร้างมีอยู่แล้ว): exit code ไม่ใช่ 0 และตารางประวัติ `drizzle.__drizzle_migrations` ว่าง
- ค่าว่าง, ไม่ตั้งค่า, URL ที่ parse ไม่ได้ และ host แบบ pooler: ล้มเหลวโดยไม่ต่อฐานข้อมูล และไม่แสดงรหัสผ่าน
- เพิ่มหลัง code review: สคริปต์ปฏิเสธ URL ที่ไม่ใช่ `postgres://` หรือไม่มี host, `git clean` ไม่ใช้ `-ff` เพื่อไม่ลบ git repo ซ้อน, README มีกติกาเรื่องลำดับเวลาของไฟล์ migration (Drizzle ข้ามไฟล์ที่เก่ากว่า migration ล่าสุดที่รันแล้วโดยไม่เตือน)
- ทำให้พังโดยตั้งใจ: เอา guard ค่าว่างออก (2 เทสต์ล้ม), เอา guard pooler ออก (1 เทสต์ล้ม), กลืน exit code ของ migrate (1 เทสต์ล้ม) แล้วคืนค่าแล้วผ่านครบ 26 ข้อ
- `pnpm lint`, `tsc --noEmit`, `pnpm depcruise`, เทสต์ unit, e2e และ integration ผ่าน

**ช่องที่ยังไม่ติ๊กและเหตุผล:**

- ลำดับของ pipeline: เขียนไว้ใน workflow แล้ว แต่ GitHub ยังไม่เคยรัน และไม่มี `actionlint` ในเครื่องนี้จึงยังไม่ได้ตรวจ syntax ของ workflow ที่แก้
- Migrate ด้วย connection แบบตรง: สคริปต์บังคับว่าไม่ใช่ pooler แต่ secret ยังไม่มีอยู่จริง
- API เชื่อม Neon ผ่าน pooler ด้วย `app_tenant`: เป็นแค่ขั้นตอนใน README `DatabaseModule` ยังไม่ถูก import ใน `AppModule` จนกว่าตั๋ว 08 และ `DATABASE_URL` ยังไม่ถูกตั้ง
- PR ทดลองที่ migration ล้มเหลวแล้วไม่ deploy: ต้อง merge เข้า `main` จริงจึงจะพิสูจน์ได้ ที่ทำได้ในเครื่องคือพิสูจน์ว่าขั้น migrate ล้มเหลวด้วย exit code ไม่ใช่ 0 ส่วนการที่ขั้นถัดไปไม่รันเป็นพฤติกรรมของ GitHub Actions
- Migration ที่รันซ้ำไม่ทำให้ pipeline พัง: พิสูจน์กับ Postgres ในเครื่องแล้ว ยังไม่พิสูจน์กับ Neon

**สิ่งที่เหลือ (เจ้าของโปรเจกต์):**

1. สร้างโปรเจกต์ Neon (Postgres 18) และ Migration role ตั้งรหัสผ่านใน Console แล้วตั้ง Secret `MIGRATION_DATABASE_URL` ใน Environment `production` ตาม README
2. ยืนยันว่า Migration role ที่สร้างจาก Console สร้าง role ใหม่ได้ และตั้งรหัสผ่านให้ `app_tenant` ได้ ถ้าไม่ได้ ต้องหา role อื่นหรือวิธีอื่น (ตั๋ว 05 ระบุเรื่องนี้ไว้ว่ายังไม่ได้ตรวจ)
3. ตรวจ workflow ด้วย `actionlint` แล้ว merge เข้า `main` เพื่อรันจริงครั้งแรก
4. ทำ PR ทดลองที่มี migration เสีย ยืนยันว่า deploy ไม่รัน แล้วลบทิ้งด้วย PR ถัดไป
5. ตั้ง `DATABASE_URL` (pooler, `app_tenant`) ในโปรเจกต์ API บน Vercel เมื่อตั๋ว 08 ต้องใช้

**เรื่องที่ควรรู้:**

- `git clean -fdx` หลังขั้น migrate ลบไฟล์ที่ git ไม่ได้ติดตามทั้งหมดใน checkout เพื่อให้การอัปโหลดไป Vercel เหมือนเดิมคือมีแต่ซอร์ส ไม่ได้ตรวจว่า Vercel CLI ข้าม `node_modules` เองอยู่แล้วหรือไม่ จึงเลือกทางที่ไม่ต้องพึ่งข้อนั้น
- ถ้า migrate สำเร็จแต่ deploy API ล้มเหลว ฐานข้อมูลจะใหม่กว่าโค้ดบน production ซึ่งเป็นเหตุผลของกติกา "เข้ากันได้กับโค้ดเวอร์ชันก่อนหน้า" ใน README
