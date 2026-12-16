# 03: Approval และการปฏิเสธ

**Blocked by:** 02

**Status:** ready-for-human

ตั๋วนี้ทำ service ที่ใช้ทั้งการบันทึกแทนของพนักงานและ Customer Portal ([ตั๋ว 10](10-portal-api.md)) แต่เปิด route เฉพาะของพนักงาน

- [ ] Approval เป็น transaction เดียวตาม[ขั้นตอนใน architecture.md](../../../docs/architecture.md#quotation-และ-approval): `UPDATE quotations ... WHERE status = 'SENT' AND expires_at > now()`, เขียน `approvals`, จองทุกรายการ Part ด้วย `InventoryService.reserve` โดยแต่ละบรรทัดชี้ `quotation_item_id`, เปลี่ยน Work Order เป็น IN_PROGRESS หรือ WAITING_FOR_PARTS ตามผล `short`, เขียน Audit Log และ Notification (AC-14, AC-15, AC-16)
- [ ] ถ้า conditional update ไม่โดนแถว ตอบ error ที่บอกได้ว่าตอบแล้ว หมดอายุ หรือถูกแทนแล้ว และไม่เปลี่ยนอะไร (AC-12, AC-17)
- [ ] Staff-recorded Approval: Owner และ Receptionist บันทึกแทนโดยระบุช่องทางที่ไม่ใช่ `PORTAL` และ `recorded_by_user_id` เป็นผู้บันทึก (AC-13)
- [ ] ใช้ `Idempotency-Key` บังคับ `operation = 'APPROVAL'` (AC-06)
- [ ] การปฏิเสธเขียน `rejected_*` และเปลี่ยน Work Order ใน transaction เดียวกัน: ฉบับแรกกลับ DIAGNOSING (AC-18) ฉบับเพิ่มเติมของงานที่มี Approval แล้วกลับ IN_PROGRESS ([Q5](../spec.md#การตัดสินใจของเจ้าของโปรเจกต์-16-ธค-2569)) ไม่เกิด Reservation
- [ ] เพิ่ม transition WAITING_FOR_APPROVAL → IN_PROGRESS สำหรับการปฏิเสธฉบับเพิ่มเติมใน transition table พร้อมเทสต์ unit (AC-26)
- [ ] ลำดับการล็อกตาม[สเป็ก](../spec.md#ลำดับการล็อก) และติด `@RetryOnDeadlock()`
- [ ] Notification ถึง Owner และ Receptionist ที่ใช้งานอยู่ และ Technician ที่รับมอบหมาย
- [ ] อ่านประวัติการตัดสินใจ: ใครตัดสิน ช่องทางใด ใครบันทึก เมื่อใด ทั้งรับและปฏิเสธ
- [ ] เทสต์: Approval ซ้ำ, ใบหมดอายุ และ Superseded Quotation ไม่สำเร็จและไม่เปลี่ยนข้อมูลใด (ตารางปัญหาข้อ 4)
- [ ] เทสต์: สอง Approval พร้อมกันต่อ Part ชิ้นสุดท้าย ได้ Reservation หนึ่งงาน อีกงานได้ Part Request และ Available ไม่ติดลบ (ตารางปัญหาข้อ 3)
- [ ] เทสต์: error ระหว่างจองหรือเขียน Notification แล้ว Quotation, Reservation, สถานะงาน, Audit Log และ Notification ไม่เปลี่ยน (AC-14)
- [ ] เทสต์: ส่ง `Idempotency-Key` เดิมได้ผลเดิมโดยไม่จองซ้ำ, สิทธิ์แบบ matrix, อีกร้านเข้าถึงไม่ได้ และยอดตรงกับ Stock Movement
- [ ] อัปเดตป้าย Q5 ใน wireframe และ ERD
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments
