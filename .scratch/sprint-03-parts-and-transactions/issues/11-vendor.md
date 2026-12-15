# 11: `VENDOR_SEND` และ `VENDOR_RESOLVE`

**Blocked by:** 10

**Status:** resolved

ตัดเป็นอันดับแรกถ้าไม่ทัน ตาม[สเป็ก](../spec.md#เวลาและการตัดงาน)

- [x] `VENDOR_SEND` จาก Defective ไป At Vendor โดยระบุ `RETURN` หรือ `REPAIR`
- [x] `VENDOR_RESOLVE` จาก At Vendor: `REPLACED` และ `REPAIRED` เข้า Available, `CREDIT` ออกภายนอก
- [x] ชื่อผู้ขายหรือเลขอ้างอิงเก็บใน `reason` เพราะไม่มีตารางผู้ขาย
- [x] ของที่เข้า Available จัดสรรให้คิว
- [x] เพิ่มในเมนู Actions บนหน้า `/parts`
- [x] เทสต์ของทุกทาง, สิทธิ์ Owner เท่านั้น และอีกร้านเข้าถึงไม่ได้

## Comments

โค้ดเสร็จครบทุกข้อ `build`, `lint`, `depcruise`, unit test และ integration test ผ่านในเครื่อง (เทสต์ของตั๋วนี้อยู่ใน [`stock-actions.integration-spec.ts`](../../../apps/api/test/stock-actions.integration-spec.ts)) เพิ่มขั้นตอนส่งผู้ขายใน E2E `shops.spec.ts` แล้ว**แต่ยังไม่ได้รัน** และยังไม่ได้ลองหน้าจอในเบราว์เซอร์ ยังไม่ได้ merge ขึ้น production และ deploy ตาม Definition of Done เจ้าของโปรเจกต์ต้องอ่านโค้ดเพราะเป็นการเปลี่ยนสต็อก ไม่มี migration ใหม่

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- ใช้ `POST /api/parts/:id/movements` ของ[ตั๋ว 10](10-stock-actions.md) โดยส่ง `vendorAction` และ `reason`
- `reason` (ชื่อผู้ขายหรือเลขอ้างอิง) **บังคับกรอก**ทั้ง `VENDOR_SEND` และ `VENDOR_RESOLVE` ไม่เกิน 500 ตัวอักษร เพราะเป็นข้อมูลเดียวที่บอกว่าของอยู่กับใคร ฐานข้อมูลไม่ได้บังคับ บังคับที่ contract
- ยอด At Vendor เป็นจำนวนรวมต่อ Part ไม่ได้จับคู่การรับผลกับการส่งครั้งใดครั้งหนึ่ง ดังนั้นของที่ส่งแบบ `REPAIR` รับผลเป็น `REPLACED` หรือ `CREDIT` ได้
- movement ทั้งสองชนิดไม่บันทึกต้นทุนต่อชิ้น และ `CREDIT` ไม่เก็บจำนวนเงินเครดิต
- เหมือน Actions ของตั๋ว 10 คือยังกันการส่งซ้ำไม่ได้
- แท็บ Stock Movements แสดง `vendorAction` คู่กับผู้ขายหรือเลขอ้างอิง ใต้ชนิด movement

**เจ้าของโปรเจกต์ตรวจโค้ดแล้ว ผ่าน** (ยืนยันในแชตเมื่อ 15 ธ.ค. 2569)
