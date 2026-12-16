# 03: Approval และการปฏิเสธ

**Blocked by:** 02

**Status:** ready-for-human

ตั๋วนี้ทำ service ที่ใช้ทั้งการบันทึกแทนของพนักงานและ Customer Portal ([ตั๋ว 10](10-portal-api.md)) แต่เปิด route เฉพาะของพนักงาน

- [x] Approval เป็น transaction เดียวตาม[ขั้นตอนใน architecture.md](../../../docs/architecture.md#quotation-และ-approval): `UPDATE quotations ... WHERE status = 'SENT' AND expires_at > now()`, เขียน `approvals`, จองทุกรายการ Part ด้วย `InventoryService.reserve` โดยแต่ละบรรทัดชี้ `quotation_item_id`, เปลี่ยน Work Order เป็น IN_PROGRESS หรือ WAITING_FOR_PARTS ตามผล `short`, เขียน Audit Log และ Notification (AC-14, AC-15, AC-16)
- [x] ถ้า conditional update ไม่โดนแถว ตอบ error ที่บอกได้ว่าตอบแล้ว หมดอายุ หรือถูกแทนแล้ว และไม่เปลี่ยนอะไร (AC-12, AC-17)
- [x] Staff-recorded Approval: Owner และ Receptionist บันทึกแทนโดยระบุช่องทางที่ไม่ใช่ `PORTAL` และ `recorded_by_user_id` เป็นผู้บันทึก (AC-13)
- [x] ใช้ `Idempotency-Key` บังคับ `operation = 'APPROVAL'` (AC-06)
- [x] การปฏิเสธเขียน `rejected_*` และเปลี่ยน Work Order ใน transaction เดียวกัน: ฉบับแรกกลับ DIAGNOSING (AC-18) ฉบับเพิ่มเติมของงานที่มี Approval แล้วกลับ IN_PROGRESS ([Q5](../spec.md#การตัดสินใจของเจ้าของโปรเจกต์-16-ธค-2569)) ไม่เกิด Reservation
- [x] เพิ่ม transition WAITING_FOR_APPROVAL → IN_PROGRESS สำหรับการปฏิเสธฉบับเพิ่มเติมใน transition table พร้อมเทสต์ unit (AC-26)
- [x] ลำดับการล็อกตาม[สเป็ก](../spec.md#ลำดับการล็อก) และติด `@RetryOnDeadlock()`
- [x] Notification ถึง Owner และ Receptionist ที่ใช้งานอยู่ และ Technician ที่รับมอบหมาย
- [x] อ่านประวัติการตัดสินใจ: ใครตัดสิน ช่องทางใด ใครบันทึก เมื่อใด ทั้งรับและปฏิเสธ
- [x] เทสต์: Approval ซ้ำ, ใบหมดอายุ และ Superseded Quotation ไม่สำเร็จและไม่เปลี่ยนข้อมูลใด (ตารางปัญหาข้อ 4)
- [x] เทสต์: สอง Approval พร้อมกันต่อ Part ชิ้นสุดท้าย ได้ Reservation หนึ่งงาน อีกงานได้ Part Request และ Available ไม่ติดลบ (ตารางปัญหาข้อ 3)
- [x] เทสต์: error ระหว่างจองหรือเขียน Notification แล้ว Quotation, Reservation, สถานะงาน, Audit Log และ Notification ไม่เปลี่ยน (AC-14)
- [x] เทสต์: ส่ง `Idempotency-Key` เดิมได้ผลเดิมโดยไม่จองซ้ำ, สิทธิ์แบบ matrix, อีกร้านเข้าถึงไม่ได้ และยอดตรงกับ Stock Movement
- [x] อัปเดตป้าย Q5 ใน wireframe และ ERD
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (16 ธ.ค. 2569): [`approvals.integration-spec.ts`](../../../apps/api/test/approvals.integration-spec.ts), integration, unit, API e2e, lint, depcruise และ smoke ของ route กับ stack ในเครื่อง ยังไม่ได้ merge หรือ deploy ไม่มี migration ใหม่ เจ้าของโปรเจกต์ต้องอ่านโค้ดเพราะเป็นการเปลี่ยนสต็อก

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- route คือ `POST .../quotations/{quotationId}/approval` (201) และ `.../rejection` (200) รับ `channel` ที่ไม่ใช่ `PORTAL` ทั้งสองคืนรายการ Quotation ของงาน
- ประวัติการตัดสินใจอยู่ในช่อง `decision` ของแต่ละใบใน `GET .../quotations` ไม่มี route แยก
- ใบที่ตอบไม่ได้ตอบ 409: `QUOTATION_ALREADY_ANSWERED`, `QUOTATION_EXPIRED`, `QUOTATION_SUPERSEDED` หรือ `NOT_WAITING_FOR_APPROVAL` (งานที่ยกเลิกแล้วแต่ใบยัง `SENT`)
- Notification ส่งตามสเป็ก จึงรวมถึงพนักงานคนที่กดบันทึกเองด้วย
- transition `WAITING_FOR_APPROVAL → IN_PROGRESS` แบบ `quotation` มีอยู่ใน table แล้ว และ [`transitions.spec.ts`](../../../apps/api/src/work-orders/transitions.spec.ts) ตรวจอยู่แล้ว จึงไม่ได้เพิ่ม
- `quotations` เรียก `customers` และ `users` ตรง ๆ เพื่อหาชื่อผู้ตัดสินและผู้บันทึก แก้ตารางโมดูลใน architecture.md แล้ว

สำหรับ [ตั๋ว 10](10-portal-api.md): `QuotationsService.approve` และ `reject` รับ channel `PORTAL` ได้และจะไม่เก็บผู้บันทึก แต่ policy ยังรับเฉพาะ Owner และ Receptionist ตั๋ว 10 ต้องเพิ่มสิทธิ์ของ Customer พร้อมตรวจว่าเป็นงานของตัวเอง

ข้อที่ควรดู: ฉบับเพิ่มเติมที่อะไหล่ครบจะทำให้งานเป็น IN_PROGRESS ตามผลของฉบับนั้น (AC-15) แม้ยังมี Part Request ของชิ้นทดแทนค้างคิวอยู่
