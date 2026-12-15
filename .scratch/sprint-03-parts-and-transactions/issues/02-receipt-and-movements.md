# 02: `RECEIPT`, Stock Movement และการตรวจยอด

**Blocked by:** 01

**Status:** resolved

- [x] มีจุดเดียวใน `inventory` ที่ย้ายยอดระหว่างสถานะ โดยเขียน `stock_levels`, Stock Movement และ Audit Log ใน transaction เดียวกัน movement ชนิดอื่นใช้จุดเดียวกันนี้
- [x] การย้ายยอดเป็น conditional update ตาม [ADR-0005](../../../docs/adr/0005-stock-buckets-reservation-and-conditional-update.md) ถ้ายอดต้นทางไม่พอ ตอบ 409 และไม่มีอะไรเปลี่ยน
- [x] `RECEIPT` เข้า Available หรือ Quarantine พร้อมต้นทุนต่อหน่วย และเขียนทับ `parts.unit_cost_satang` เฉพาะ Owner
- [x] ฟังก์ชันตรวจยอดตาม[กติกาใน ERD](../../../docs/erd.md#inventory) คืนรายการ Part และสถานะที่ไม่ตรง และ helper ของเทสต์เรียกใช้ได้หลังทุกกรณี
- [x] อ่านประวัติ Stock Movement แบบแบ่งหน้า กรองตาม Part ได้ เฉพาะ Owner
- [x] ฟอร์ม `RECEIPT` และแท็บ Stock Movements บนหน้า `/parts`
- [x] เทสต์: error กลาง transaction แล้ว rollback ทั้งยอด, movement และ Audit Log
- [x] เทสต์: อีกร้านเข้าถึงไม่ได้ และสิทธิ์แบบ matrix

## Comments

โค้ดเสร็จครบทุกข้อและเทสต์ผ่านในเครื่อง ยังไม่ได้ merge ขึ้น production และ deploy ตาม Definition of Done

จุดเดียวที่ย้ายยอดคือ `StockLedgerService.move()` ใน `inventory/stock-ledger.service.ts` ตั๋วถัดไปเรียกจากภายใน `inventory`:

- รับ `type`, `partId`, `from`, `to`, `quantity`, `actorUserId` และคอลัมน์เสริมของ movement คืน id ของ movement
- ทำงานใน transaction ของผู้เรียก แถว `stock_levels` ถูกล็อกจนกว่าจะ commit ถ้าย้ายหลาย Part ต้องเรียงตาม `part_id`
- ยอดต้นทางไม่พอตอบ 409 `INSUFFICIENT_STOCK`, ไม่พบ Part ตอบ 404
- การตรวจยอดคือ `StockLedgerService.mismatches()` เทสต์เรียก `expectStockToBalance(app, shopId)` จาก `test/support.ts`
- การจัดสรรคิวหลังยอด Available เพิ่ม และการจองบางส่วน (ล็อกแถวก่อนเลือกจำนวน) ยังไม่มี เป็นของ[ตั๋ว 05](05-reservation-and-queue.md)

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- route คือ `POST /api/parts/:id/receipts` (ตอบ Part พร้อมยอดใหม่) และ `GET /api/stock-movements?partId=&page=` หน้าละ 20 รายการ ใหม่สุดก่อน
- จำนวนต่อหนึ่ง movement ไม่เกิน 100,000 (`MAX_MOVEMENT_QUANTITY`) กันพิมพ์ผิดและยอดล้นคอลัมน์
- Audit Log ของ movement ใช้ action `stock.<ชนิด>` ผูกกับ Part ส่วน `RECEIPT` เขียน `part.updated` (ต้นทุนเดิมและใหม่) อีกหนึ่งรายการทุกครั้ง แม้ต้นทุนไม่เปลี่ยน
- การแก้ Part เปลี่ยนจากล็อก `FOR UPDATE` เป็น `FOR NO KEY UPDATE` เพื่อไม่ให้ชนกับ movement และ Reservation ที่อ้างถึง Part
- `inventory` เรียก `users` เพิ่ม เพื่อแสดงชื่อผู้ทำในประวัติ (แก้ตารางโมดูลใน `architecture.md` แล้ว)
- คอลัมน์ Work Order ในแท็บประวัติแสดงเป็นลิงก์ "ดูงาน" ไม่แสดงเลข WO เพราะ `inventory` เรียก `work-orders` ไม่ได้ ตอนนี้ยังไม่มี movement ที่ผูกกับงานบนหน้าจอจริง
- เพิ่มคอลัมน์ "จาก → ไป" จาก wireframe เพราะ `RECEIPT` เข้าได้สองยอด
- `RECEIPT` ยังกันการส่งซ้ำไม่ได้ จนกว่า[ตั๋ว 03](03-idempotency-key.md) จะเสร็จ


**เจ้าของโปรเจกต์ตรวจโค้ดแล้ว ผ่าน** (ยืนยันในแชตเมื่อ 15 ธ.ค. 2569)
