# 07: Issue และการจัดการ deadlock

**Blocked by:** 03, 05

**Status:** resolved

- [x] อ่าน Reservation และ Part Request ของ Work Order ได้ พนักงานทุกบทบาทอ่านได้
- [x] Issue หลายรายการด้วยคำขอเดียว เฉพาะ Owner และ Technician ที่รับมอบหมาย เมื่องานเป็น `IN_PROGRESS`
- [x] ตัดจาก Reservation ของ Work Order นั้นเท่านั้นด้วย conditional update และเขียน `ISSUE` พร้อมต้นทุนต่อหน่วย (AC-21, AC-22)
- [x] รายการใดไม่พอ ล้มเหลวทั้งคำขอ
- [x] ใช้ `Idempotency-Key`
- [x] ล็อกตาม[ลำดับในสเป็ก](../spec.md#ลำดับการล็อก)
- [x] เมื่อเจอ `40P01` รันทั้ง transaction ใหม่ ไม่เกิน 3 ครั้ง เฉพาะ route ที่เปิดไว้ route อัปโหลดรูปต้องไม่ถูกรันซ้ำ
- [x] เทสต์ยืนยันว่า handler ถูกเรียกใหม่จริงตอน retry ผ่าน `ShopTransactionInterceptor` ไม่ใช่แค่ใน service
- [x] เทสต์: สองคำขอพร้อมกันจาก Reservation เดียวกัน 1 ชิ้น สำเร็จคำขอเดียว
- [x] เทสต์: สร้าง deadlock จริงกับ Postgres แล้วคำขอสำเร็จหลัง retry และยอดตรง
- [x] เทสต์: สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้

## Comments

โค้ดเสร็จครบทุกข้อและเทสต์ผ่านในเครื่อง ([`issue.integration-spec.ts`](../../../apps/api/test/issue.integration-spec.ts), [`deadlock.integration-spec.ts`](../../../apps/api/test/deadlock.integration-spec.ts)) ยังไม่ได้ merge ขึ้น production และ deploy ตาม Definition of Done เจ้าของโปรเจกต์ต้องอ่านโค้ดเพราะเป็นการเปลี่ยนสต็อกและการรัน transaction ซ้ำ ไม่มี migration ใหม่และไม่มีหน้าจอ (Sprint 4)

route:

- `GET /api/work-orders/:id/parts` ได้ `{ reservations, partRequests }` ของงานนั้น
- `POST /api/work-orders/:id/parts/issues` รับ `{ lines: [{ reservationId, quantity }] }` พร้อม `Idempotency-Key` ตอบ 201 ด้วยรูปเดียวกับ `GET`

สำหรับตั๋วถัดไป:

- [ตั๋ว 09](09-return-and-defective-in-work.md): เพิ่ม route ใน `work-order-parts.controller.ts` และ `work-order-parts.service.ts`
- route ใดต้องการ retry ให้ติด `@RetryOnDeadlock()` จาก `src/retry-on-deadlock.ts` ติดได้เฉพาะ route ที่ผลทั้งหมดอยู่ในฐานข้อมูล

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- "ไม่เกิน 3 ครั้ง" หมายถึงรันซ้ำได้ 3 ครั้ง รวมครั้งแรกเป็น 4 ถ้ายัง deadlock ตอบ 500 และ key ไม่ถูกเก็บ จึงส่งซ้ำได้
- เปิด retry เฉพาะ Issue ส่วน `RECEIPT` และการเปลี่ยนสถานะยังไม่เปิด
- ระบุรายการด้วย `reservationId` ไม่ใช่ `partId` เพราะงานหนึ่งมีหลาย Reservation ของ Part เดียวกันได้ สองบรรทัดที่อ้าง Reservation เดียวกันนับรวมกัน ส่งได้ไม่เกิน 50 บรรทัด
- Reservation ที่ไม่ใช่ของงานนี้ตอบ 404, ยอดจองคงเหลือไม่พอตอบ 409 `INSUFFICIENT_RESERVATION` และงานไม่ใช่ `IN_PROGRESS` ตอบ 409 `NOT_IN_PROGRESS`
- สิทธิ์ถูกตรวจสองครั้ง คือก่อนใช้ key (ไม่ล็อก) และหลังล็อก Work Order ถ้า Technician ถูกถอดจากงานแล้วส่งคำขอเดิมซ้ำจะได้ 403 ไม่ใช่ผลเดิม
- การส่งซ้ำได้ผล ณ ตอนเบิกครั้งแรก แม้งานจะเปลี่ยนสถานะไปแล้ว
- ต้นทุนบน `ISSUE` อ่านจาก Part หลังล็อกยอด และไม่แสดงในสองคำตอบนี้

**เจ้าของโปรเจกต์ตรวจโค้ดแล้ว ผ่าน** (ยืนยันในแชตเมื่อ 15 ธ.ค. 2569)
