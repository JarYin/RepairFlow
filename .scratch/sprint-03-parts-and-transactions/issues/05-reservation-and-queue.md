# 05: Reservation, Part Request และการจัดสรรคิว

**Blocked by:** 02, 04

**Status:** resolved

ไม่มี route สำหรับจอง เพราะการจองเกิดจาก Approval ใน Sprint 4 เทสต์เรียก service ของ `inventory` โดยตรง

- [x] service จองหลายรายการให้ Work Order ใน transaction ของผู้เรียก ล็อก `stock_levels` เรียงตาม `part_id`
- [x] ของไม่พอ จองเท่าที่มีและสร้าง Part Request เฉพาะส่วนที่ขาด ตาม[ตัวอย่างการจอง](../../../docs/architecture.md#การแย่งอะไหล่) และบอกผู้เรียกว่ามีของขาดหรือไม่
- [x] ทุก movement ที่เพิ่ม Available จัดสรรให้คิวของ Part นั้นตามลำดับ ใน transaction เดียวกัน โดยหัวคิวได้เท่าที่มีก่อน
- [x] การจัดสรรสร้าง Reservation ที่ชี้ `part_request_id`, เขียน `RESERVE` และปิด Part Request เป็น `FULFILLED` เมื่อครบ
- [x] `inventory` ประกาศ port และ `work-orders` implement เพื่อเขียน Notification ถึง Technician ที่รับมอบหมาย หรือ Owner ถ้าไม่มี ใน transaction เดียวกัน (AC-19)
- [x] เทสต์: สองการจองพร้อมกันต่อชิ้นสุดท้าย ได้ Reservation หนึ่งงาน อีกงานได้ Part Request และ Available ไม่ติดลบ
- [x] เทสต์: `RECEIPT` พร้อมกับการจอง ไม่แซงคิว
- [x] เทสต์: error ตอนเขียน Notification แล้ว rollback ทั้ง `RECEIPT`
- [x] เทสต์: จอง Part ของร้านอื่นไม่ได้ และยอดตรงกับ Stock Movement

## Comments

โค้ดเสร็จครบทุกข้อและเทสต์ผ่านในเครื่อง ([`reservations.integration-spec.ts`](../../../apps/api/test/reservations.integration-spec.ts)) ยังไม่ได้ merge ขึ้น production และ deploy ตาม Definition of Done เจ้าของโปรเจกต์ต้องอ่านโค้ดเพราะเป็นการเปลี่ยนสต็อก ไม่มี migration ใหม่

สำหรับตั๋วถัดไป:

- จองด้วย `InventoryService.reserve(actorUserId, workOrderId, lines)` ได้ `{ short }` ผู้เรียกตรวจสิทธิ์เองและล็อก Work Order ก่อน บรรทัดมี `replacesMovementId` ได้ สำหรับชิ้นทดแทน ([ตั๋ว 09](09-return-and-defective-in-work.md))
- การจัดสรรคิวอยู่ใน `StockLedgerService.move()` ทุก movement ที่ `to` เป็น `AVAILABLE` จัดสรรเอง ผู้เรียกไม่ต้องทำอะไร ([ตั๋ว 09](09-return-and-defective-in-work.md), [10](10-stock-actions.md), [11](11-vendor.md))
- [ตั๋ว 08](08-release-on-cancel-and-complete.md): ต้องเปลี่ยน Part Request ของงานเป็น `CANCELLED` ก่อน `RELEASE` ไม่อย่างนั้นของจะกลับไปให้งานเดิม ลำดับคือ ล็อก Work Order → หา Part ของงานจาก Reservation และ Part Request → `lockLevels(partIds)` → อ่าน Reservation และ Part Request ใหม่ (`RECEIPT` อาจเพิ่งจัดสรรให้) → ยกเลิกคิว → `RELEASE`
- ใครก็ตามที่แก้ `part_requests` (รวมการเลื่อนลำดับใน[ตั๋ว 06](06-queue-screen.md)) ให้ล็อก `stock_levels` ของ Part นั้นก่อนด้วย `lockLevels`

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- port คือ `AllocationListener.partAllocated()` และ `work-orders` เป็นคนเขียน Notification เอง `inventory` จึงไม่ต้องรู้ผู้รับ implementation อยู่ใน global module `AllocationNotifierModule` เพื่อไม่ให้ module เรียกกันเป็นวง
- Technician ที่รับมอบหมายแต่ถูกปิดบัญชีหรือเปลี่ยนบทบาทไปแล้ว นับว่าไม่มี Notification จึงไปที่ Owner
- Notification หนึ่งรายการต่อการจัดสรรหนึ่งครั้ง (`part.allocated`) บอกเลขงาน, ชื่อ Part, จำนวน และจำนวนที่ยังรอ
- ผู้ทำของ `RESERVE` จากคิวคือคนที่ทำให้ของเข้า เช่น Owner ที่รับเข้า
- สองบรรทัดของ Part เดียวกันได้ Reservation และ Part Request แยกกัน เพราะ Sprint 4 ต้องผูกกับรายการใน Quotation
- ลำดับคิวเป็น `queue_position` ต่อ Part เริ่มจากค่าสูงสุดของรายการที่ยัง `QUEUED` บวกหนึ่ง
- การล็อก Work Order (`WorkOrdersService.find`) เปลี่ยนจาก `FOR UPDATE` เป็น `FOR NO KEY UPDATE` เพราะการจัดสรรเขียนแถวที่อ้างถึง Work Order ขณะถือล็อกสต็อก ถ้าใช้ `FOR UPDATE` จะ deadlock กับการยกเลิกงาน

**เจ้าของโปรเจกต์ตรวจโค้ดแล้ว ผ่าน** (ยืนยันในแชตเมื่อ 15 ธ.ค. 2569)
