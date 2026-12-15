# 10: อะไหล่เสียในคลัง ตรวจ ตัดทิ้ง และปรับยอด

**Blocked by:** 05

**Status:** resolved

ทุกอย่างในตั๋วนี้เป็นของ Owner เท่านั้น ตาม[ตารางสิทธิ์](../../../docs/architecture.md#authentication-และ-authorization)

- [x] `MARK_DEFECTIVE` จาก Available ต้องระบุ `STORE_DAMAGE` หรือ `DOA`
- [x] `INSPECT_PASS` และ `INSPECT_FAIL` จาก Quarantine
- [x] `SCRAP` จาก Quarantine หรือ Defective ต้องระบุเหตุผล
- [x] `COUNT_ADJUST` เพิ่มหรือลด Available ต้องระบุเหตุผล และลดจนติดลบไม่ได้
- [x] ทางที่เพิ่ม Available จัดสรรให้คิว
- [x] เมนู Actions บนหน้า `/parts` ตาม [wireframe](../../../docs/wireframes/inventory.md)
- [x] เทสต์ของทุกชนิด รวมกรณียอดไม่พอ, สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้

## Comments

โค้ดเสร็จครบทุกข้อและเทสต์ผ่านในเครื่อง ([`stock-actions.integration-spec.ts`](../../../apps/api/test/stock-actions.integration-spec.ts) และ E2E ใน `shops.spec.ts`) ยังไม่ได้ merge ขึ้น production และ deploy ตาม Definition of Done เจ้าของโปรเจกต์ต้องอ่านโค้ดเพราะเป็นการเปลี่ยนสต็อก ไม่มี migration ใหม่

สำหรับ[ตั๋ว 11](11-vendor.md):

- เพิ่ม `VENDOR_SEND` และ `VENDOR_RESOLVE` เป็นอีกสองรูปแบบใน `stockActionRequestSchema` แล้วเพิ่ม case ใน `movementOf()` ของ `inventory.service.ts` route, สิทธิ์ และการจัดสรรคิวใช้ของเดิมได้เลย
- ฝั่งหน้าเว็บ เพิ่มใน `STOCK_ACTIONS` และช่องกรอกใน `parts/stock-action-form.tsx` ชื่อช่องต้องตรงกับ contract

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- ใช้ route เดียว `POST /api/parts/:id/movements` โดย `type` ใน body บอกว่าทำอะไร ตอบ 201 พร้อม Part และยอดใหม่ `RECEIPT` ยังอยู่ที่ `/receipts`
- `COUNT_ADJUST` ส่ง `direction` เป็น `INCREASE` หรือ `DECREASE` กับจำนวนที่เป็นบวก ไม่ใช้จำนวนติดลบ
- เหตุผลยาวไม่เกิน 500 ตัวอักษร `MARK_DEFECTIVE` และการตรวจไม่มีช่องเหตุผล
- ต้นทุนของ `MARK_DEFECTIVE` จากคลังใช้ `parts.unit_cost_satang` ขณะนั้น โดยล็อก `stock_levels` ก่อนอ่าน
- Actions เหล่านี้ยังกันการส่งซ้ำไม่ได้ เพราะสเป็กให้ `Idempotency-Key` กับ Issue และ `RECEIPT` เท่านั้น
- แท็บ Stock Movements แสดงเหตุผลหรือชนิดของเสียใต้ชนิด movement ไม่อย่างนั้นเหตุผลที่บังคับกรอกจะดูบนหน้าจอไม่ได้

**เจ้าของโปรเจกต์ตรวจโค้ดแล้ว ผ่าน** (ยืนยันในแชตเมื่อ 15 ธ.ค. 2569)
