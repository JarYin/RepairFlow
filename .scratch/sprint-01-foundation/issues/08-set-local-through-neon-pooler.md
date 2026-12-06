# 08: ทดลอง `SET LOCAL` ผ่าน pooler

**What to build:** ได้คำตอบจาก production จริงว่าการตั้งค่า Shop ด้วย `SET LOCAL` ผ่าน pooler ของ Neon ไม่รั่วข้าม request ซึ่งเป็นความเสี่ยงที่ใหญ่ที่สุด เพราะ RLS ทั้งระบบต้องอาศัยข้อนี้

**Blocked by:** 06, 07

**Status:** ready-for-human

เจ้าของโปรเจกต์ต้องอ่านโค้ดและตรวจผลการทดลองด้วยตนเอง

- [ ] ทดลองผ่านโดเมนของ Web โดยใช้โมดูล `database` และ `app_tenant` ผ่าน pooler
- [ ] คำขอพร้อมกันด้วยค่า Shop ต่างกันเห็นเฉพาะแถวของตนภายใต้ `FORCE` RLS อย่างน้อย 100 รอบ
- [ ] Transaction ถัดไปที่ไม่ตั้งค่าเห็นศูนย์แถว
- [ ] ยืนยันบน Neon ว่า `app_tenant` มี `rolsuper = false` และ `rolbypassrls = false`
- [ ] ไม่มีข้อมูลจริงของ Shop ในการทดลอง
- [ ] บันทึกผลพร้อมตัวเลขสำหรับ Sprint Log และถ้าไม่ผ่านต้องมี ADR ใหม่ก่อนเริ่ม Sprint 2

## Comments

**สถานะ (2026-12-06): โค้ดและสคริปต์เสร็จ ยังไม่มีผลบน Neon**

เจ้าของโปรเจกต์เลื่อน deploy ไปหลัง Sprint 1 (ตั๋ว 04 และ 06) และยังไม่มี Neon ตั๋วนี้จึงทำได้เท่าที่ตรวจกับ Postgres ในเครื่อง ไม่ติ๊กช่องใดเพราะทุกช่องต้องใช้ผลจาก pooler จริง

**สิ่งที่ทำแล้ว**

- route ใหม่ใน `spike` (อยู่หลังค่าลับและ flag เดิม): `POST /api/spike/set-local/seed?shop=<uuid>` เพิ่มแถวหนึ่งแถวของ Shop นั้น, `GET .../read?shop=<uuid>` คืน Shop ที่มองเห็นกับจำนวนแถว, `GET .../unscoped` เปิด transaction ที่ไม่ตั้ง Shop แล้วคืนจำนวนแถว ค่า `app.shop_id` (ว่างนับเป็น `null`) และ `current_user` พร้อม `rolsuper` กับ `rolbypassrls`
- seed/read ผ่าน `DatabaseService.runInShopTransaction` ตัวเดียวกับที่โมดูลจริงจะใช้ ส่วน `unscoped` ใช้ Pool เดียวกัน จึงอาจได้ connection ที่เพิ่งใช้กับ Shop อื่น
- `SpikeModule` import `DatabaseModule` จึงต้องมี `DATABASE_URL` ทุกครั้งที่เปิด `SPIKE_ENABLED` และ `DatabaseModule` export `PG_POOL` เพิ่มเพื่อให้ `unscoped` ใช้ ตั๋ว 10 ต้องถอน `PG_POOL` ออกจาก `exports` ของ `DatabaseModule`, บรรทัดหมายเหตุใน `.env.example` และ `DATABASE_URL` ที่ stub ใน `spike.e2e-spec.ts` ด้วย
- `apps/api/scripts/probe-set-local.mjs`: ตรวจ role ก่อน (ถ้า `rolsuper` หรือ `rolbypassrls` ไม่ใช่ `false` จะหยุดทันที), seed Shop ที่สุ่ม UUID ขึ้นเอง 4 ร้าน, แล้วทำ 100 รอบ รอบละ read ของทุก Shop พร้อม `unscoped` 2 ครั้งพร้อมกัน แต่ละ Shop ต้องเห็นแถวของตนแถวเดียว และ `unscoped` ต้องเห็น 0 แถวกับไม่มีค่า Shop ผลเป็น PASS เมื่อครบ 100 รอบ ไม่มี violation และไม่มีคำขอที่ล้ม, FAIL เมื่อมี violation, INCONCLUSIVE กรณีอื่น
- เทสต์ `apps/api/test/spike-set-local.integration-spec.ts` (9 ข้อ กับ Postgres ในเครื่องด้วย `app_tenant`): 401 ไม่มีค่าลับ, 400 เมื่อ Shop id ไม่ใช่ UUID, แต่ละ Shop เห็นเฉพาะแถวตน, Shop ที่ไม่มีแถวเห็นศูนย์, `unscoped` เห็นศูนย์และรายงาน role, และ 20 รอบของคำขอที่ซ้อนกัน เทสต์นี้ลบพร้อมโมดูลในตั๋ว 10

**ตรวจในเครื่องแล้ว (ไม่ใช่หลักฐานของ Neon)**

- รัน API กับ Web ในเครื่องด้วย `SPIKE_ENABLED=true` แล้วรัน `probe-set-local.mjs http://localhost:3000`: 100 รอบ 600 คำขอ ไม่มีคำขอล้ม ไม่มี violation ค่ากลางของเวลาเรียก 22 ms ผล PASS, role เป็น `app_tenant` ที่ `rolsuper = false` และ `rolbypassrls = false`
- เรียกด้วย 5 รอบได้ INCONCLUSIVE, ค่าลับผิดหรือต่อไม่ได้ออกด้วย exit 2 พร้อมข้อความที่ไม่แสดงค่าลับ
- ทำให้พังโดยตั้งใจ: เปลี่ยน `set_config(..., true)` เป็น `false` (เท่ากับ `SET` แทน `SET LOCAL`) ใน `DatabaseService` แล้วคืนค่า: เทสต์ integration ล้ม 2 ข้อ (`unscoped` และคำขอที่ซ้อนกัน) และ `probe-set-local.mjs` ล้มพร้อม violation ตั้งแต่รอบที่ 4 ส่วน read ของแต่ละ Shop จับการรั่วไม่ได้เพราะตั้ง Shop เองทุกครั้ง มีแต่ `unscoped` ที่จับได้
- หลัง code review: `unscoped` รายงาน `viaPooler` (host ของ `DATABASE_URL` มี `-pooler` หรือไม่ ดูแค่ชื่อ host) สคริปต์จึงได้ INCONCLUSIVE เมื่อต่อแบบตรง เว้นแต่ตั้ง `ALLOW_DIRECT=1` สำหรับรันในเครื่อง, สคริปต์บังคับว่า role ต้องชื่อ `app_tenant`, ส่ง `cache: 'no-store'`, และ `unscoped` ส่ง error ให้ `client.release` เพื่อไม่ให้ connection ที่อาจเสียกลับเข้า pool
- `tsc --noEmit`, `pnpm lint`, `pnpm depcruise`, unit, e2e (เฉพาะ `spike` และ `health`) และ integration ผ่าน

**สิ่งที่ยังพิสูจน์ไม่ได้ในเครื่อง**

- Postgres ในเครื่องไม่มี pooler การรั่วข้าม request ผ่าน PgBouncer แบบ transaction mode จึงยังไม่เคยถูกทดสอบ ผลข้างต้นพิสูจน์แค่ว่าโค้ดและสคริปต์ถูกต้อง
- ตอนรันตรวจ มีไฟล์ของตั๋ว 09 ค้างอยู่ใน working tree (เซสชันอื่นกำลังทำ) จึงรัน e2e เฉพาะ `spike` และ `health`

**สิ่งที่เหลือ (เจ้าของโปรเจกต์ ต้อง deploy ก่อน)**

1. ทำตั๋ว 06 ให้ครบ แล้วตั้ง `DATABASE_URL` (pooler, `app_tenant`) ในโปรเจกต์ API บน Vercel พร้อม `SPIKE_ENABLED=true` และ `SPIKE_SECRET`
2. รัน `SPIKE_SECRET=... node apps/api/scripts/probe-set-local.mjs https://<web-domain>` ต้องได้ PASS (100 รอบขึ้นไป) และบรรทัด `Role:` ต้องเป็น `app_tenant` ที่ `rolsuper=false, rolbypassrls=false, pooler host: true` ถ้า `pooler host` เป็น `false` สคริปต์จะไม่ให้ PASS
3. บันทึกตัวเลขลง Sprint Log, ติ๊ก `architecture.md` และเขียน ADR ใหม่ก่อนเริ่ม Sprint 2 ถ้า FAIL
4. วัด cold start ของตั๋ว 07 ซ้ำกับ route ที่แตะฐานข้อมูล (เช่น `set-local/read`) ตามที่ตั๋ว 07 ระบุไว้
