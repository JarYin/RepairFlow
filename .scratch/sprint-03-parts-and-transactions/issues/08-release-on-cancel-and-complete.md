# 08: ยกเลิก, COMPLETED และการซ่อมต่อ

**Blocked by:** 05

**Status:** resolved

- [x] เปลี่ยนเป็น `CANCELLED` หรือ `COMPLETED` แล้ว `RELEASE` ยอดที่ยังไม่เบิกทุกรายการ และเปลี่ยน Part Request ที่ `QUEUED` เป็น `CANCELLED` ใน transaction เดียวกับ Status History (AC-34)
- [x] ยกเลิกคำขอของงานตัวเองก่อนจัดสรรของที่คืนมาให้คิว จึงไม่จัดสรรกลับให้งานเดิม
- [x] ของที่เบิกไปแล้วไม่ถูกคืนอัตโนมัติ
- [x] `WAITING_FOR_PARTS → IN_PROGRESS` ถูกปฏิเสธด้วย 409 ถ้างานยังมี Part Request ที่ `QUEUED` และ `allowed.statuses` ไม่เสนอสถานะนั้น (AC-20)
- [x] หน้า Work Order บอกว่าซ่อมต่อไม่ได้เพราะรออะไหล่
- [x] เทสต์: ยกเลิกพร้อมกับ `RECEIPT` ของ Part เดียวกัน ไม่เหลือ Reservation ของงานที่ยกเลิก
- [x] เทสต์: ยกเลิกพร้อมกับ Issue ได้ผลใดผลหนึ่งครบถ้วน และยอดตรง
- [x] เทสต์: error กลาง transaction แล้วสถานะงานและยอดไม่เปลี่ยน

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง ([`release.integration-spec.ts`](../../../apps/api/test/release.integration-spec.ts)) ยังไม่ได้ merge ขึ้น production และ deploy ตาม Definition of Done เจ้าของโปรเจกต์ต้องอ่านโค้ดเพราะเป็นการเปลี่ยนสต็อก ไม่มี migration ใหม่

ที่ยังไม่ได้ทำ:

- ข้อความ "ซ่อมต่อไม่ได้เพราะรออะไหล่" บนหน้า Work Order ผ่านแค่ build และ lint ยังไม่ได้เปิดดูในเบราว์เซอร์ และบน production ยังไม่มีทางเกิดกรณีนี้จนกว่าจะมี Approval

เพิ่มหลัง merge [ตั๋ว 07](07-issue.md):

- เทสต์ "ยกเลิกพร้อมกับ Issue" อยู่ใน [`release.integration-spec.ts`](../../../apps/api/test/release.integration-spec.ts) ครอบคลุมทั้ง Issue ก่อน (ยกเลิก `RELEASE` เฉพาะยอดที่เหลือ) ยกเลิกก่อน (Issue ตอบ 409 `NOT_IN_PROGRESS` และไม่เบิกเลย) และยิงพร้อมกันจริง 5 รอบ ทุกกรณียอดตรง
- ยืนยันแล้วว่า `WorkOrderPartsService.issue` ล็อก Work Order และตรวจสถานะใหม่ก่อนล็อกสต็อก ไม่ต้องแก้โค้ด เทสต์รอที่ล็อกของ Work Order โดยเฉพาะ (`untilWorkOrderIsAwaited`) จึงจะล้มถ้าลำดับนี้เปลี่ยน

สำหรับตั๋วถัดไป:

- [ตั๋ว 09](09-return-and-defective-in-work.md): งานที่ `CANCELLED` บันทึกของเสียได้ แต่ต้องไม่จองชิ้นทดแทนให้ ไม่อย่างนั้น Reservation หรือ Part Request นั้นจะไม่มีใคร `RELEASE`
- `RELEASE` เพิ่ม `reservations.released_quantity` แล้ว ยอดที่ยังเบิกได้คือ `quantity - issued_quantity - released_quantity`

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- `WorkOrderDetail` มี `waitingForParts` (สถานะ `WAITING_FOR_PARTS` และยังมี Part Request ที่ `QUEUED`) หน้าเว็บจึงบอกเหตุผลได้โดยไม่ต้องเดาจาก `allowed.statuses` และแสดงกับทุกคนที่เปิดงาน
- คำขอซ่อมต่อที่ถูกปฏิเสธตอบ 409 รหัส `PARTS_QUEUED`
- `RELEASE` หนึ่งรายการต่อหนึ่ง Reservation ดังนั้นงานที่รออยู่อาจได้ Notification มากกว่าหนึ่งรายการจากการยกเลิกครั้งเดียว
- Part Request ที่ถูกยกเลิกคง `allocated_quantity` เดิมไว้ และไม่มี Audit Log แยก ใช้ของการเปลี่ยนสถานะงาน

**เจ้าของโปรเจกต์ตรวจโค้ดแล้ว ผ่าน** (ยืนยันในแชตเมื่อ 15 ธ.ค. 2569)
