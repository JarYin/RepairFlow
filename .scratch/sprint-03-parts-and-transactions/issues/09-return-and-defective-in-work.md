# 09: คืนของ อะไหล่เสียในงาน และชิ้นทดแทน

**Blocked by:** 07

**Status:** resolved

- [x] `RETURN_UNUSED` และ `MARK_DEFECTIVE` จากงาน เฉพาะ Owner และ Technician ที่รับมอบหมาย เมื่องานเป็น `IN_PROGRESS`, `WAITING_FOR_PARTS` หรือ `CANCELLED` (AC-23)
- [x] ทั้งสองอย่างเพิ่ม `returned_quantity` ด้วย conditional update จึงคืนหรือแจ้งเสียเกินที่เบิกไม่ได้
- [x] `MARK_DEFECTIVE` จากงานเข้า Quarantine ต้องระบุ `REPAIR_DAMAGE` หรือ `DOA` และหมายเหตุ บันทึกต้นทุนของ `ISSUE` ล่าสุดของ Reservation นั้น (AC-24, AC-25)
- [x] ถ้าต้องการชิ้นทดแทน จองใน transaction เดียวกันโดยชี้ `replaces_movement_id` ของไม่พอเข้าคิว (AC-24) ใช้ได้เมื่องานยังไม่ `CANCELLED`
- [x] ของที่คืนเข้า Available จัดสรรให้คิวตาม[ตั๋ว 05](05-reservation-and-queue.md)
- [x] เทสต์: สองคำขอคืนพร้อมกันจากชิ้นเดียว สำเร็จคำขอเดียว
- [x] เทสต์: สิทธิ์แบบ matrix, อีกร้านเข้าถึงไม่ได้ และยอดตรงกับ Stock Movement

## Comments

โค้ดเสร็จครบทุกข้อและเทสต์ผ่านในเครื่อง ([`returns.integration-spec.ts`](../../../apps/api/test/returns.integration-spec.ts)) ยังไม่ได้ merge ขึ้น production และ deploy ตาม Definition of Done เจ้าของโปรเจกต์ต้องอ่านโค้ดเพราะเป็นการเปลี่ยนสต็อก ไม่มี migration ใหม่และไม่มีหน้าจอ (Sprint 4)

route (ตอบ 201 ด้วยรูปเดียวกับ `GET /api/work-orders/:id/parts` และติด `@RetryOnDeadlock()` ทั้งคู่):

- `POST /api/work-orders/:id/parts/returns` รับ `{ reservationId, quantity }`
- `POST /api/work-orders/:id/parts/defects` รับ `{ reservationId, quantity, reason, note, needsReplacement }` โดย `needsReplacement` ไม่ส่งถือว่าไม่ต้องการ

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- หนึ่งคำขอต่อหนึ่ง Reservation ไม่ใช่หลายบรรทัดเหมือน Issue เพราะของเสียมีเหตุผล หมายเหตุ และชิ้นทดแทนของตัวเอง
- ไม่ใช้ `Idempotency-Key` ตามสเป็กที่กำหนดไว้เฉพาะ Issue และ `RECEIPT` ผลคือถ้างานยังมีของเบิกค้างมากกว่าที่ส่ง คำขอที่ส่งซ้ำจะถูกนับสองครั้ง (และจองชิ้นทดแทนสองครั้ง) เจ้าของโปรเจกต์ควรทบทวนก่อนทำหน้าจอใน Sprint 4
- สถานะอื่นตอบ 409 `PARTS_NOT_RETURNABLE`, เกินที่เบิกและยังไม่คืนตอบ 409 `INSUFFICIENT_ISSUED`, ขอชิ้นทดแทนให้งานที่ `CANCELLED` ตอบ 409 `NO_REPLACEMENT_WHEN_CANCELLED` โดยไม่บันทึกของเสีย และ Reservation ที่ไม่ใช่ของงานนี้ตอบ 404
- หมายเหตุยาวไม่เกิน 500 ตัวอักษร เก็บใน `reason` ของ movement
- ชิ้นทดแทนจำนวนเท่ากับชิ้นที่เสีย และต่อท้ายคิวเหมือนการจองอื่น
- ชิ้นทดแทนเข้าคิวแล้วงานไม่เปลี่ยนเป็น `WAITING_FOR_PARTS` เอง คนซ่อมกดเอง (AC-24 บอกว่า "เปลี่ยนได้")
- ของที่คืนจัดสรรตามคิวของ Part ถ้างานเดิมอยู่หัวคิวก็ได้กลับไป

**เจ้าของโปรเจกต์ตรวจโค้ดแล้ว ผ่าน** (ยืนยันในแชตเมื่อ 15 ธ.ค. 2569)
