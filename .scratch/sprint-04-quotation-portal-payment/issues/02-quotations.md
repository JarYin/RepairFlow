# 02: ออก ส่ง และแทนฉบับของ Quotation

**Blocked by:** 01

**Status:** ready-for-human

- [x] Owner และ Receptionist ส่ง Quotation ที่มีรายการค่าแรงและ Part ได้ ใบเกิดเป็น `SENT` ทันที เก็บคำอธิบายและราคาเป็น snapshot และคำนวณ `total_satang` ฝั่ง server (AC-11)
- [x] ราคา Part เริ่มจาก `parts.unit_price_satang` และพนักงานแก้ได้ก่อนส่ง Part ต้องเป็นของร้านเดียวกัน
- [x] วันหมดอายุเป็นวันที่ หมดเมื่อจบวันตาม timezone ของ Shop และห้ามเป็นวันที่ผ่านมาแล้ว
- [x] ส่งได้จาก DIAGNOSING และ IN_PROGRESS ซึ่งเปลี่ยน Work Order เป็น WAITING_FOR_APPROVAL ใน transaction เดียวกัน ผ่าน method ของ `work-orders` ที่รับเฉพาะ transition แบบ `quotation` (AC-11)
- [x] ส่งจาก WAITING_FOR_APPROVAL คือออกฉบับใหม่: ใบ `SENT` เดิมเป็น `SUPERSEDED` และชี้ `superseded_by_quotation_id` ใน transaction เดียวกัน สถานะงานไม่เปลี่ยน (AC-12)
- [x] ไม่มี route แก้หรือลบ Quotation (AC-12)
- [x] อ่านรายการ Quotation ของงานพร้อมสถานะ วันหมดอายุ และว่าหมดอายุแล้วหรือไม่ พนักงานทุกบทบาทอ่านได้
- [x] Status History และ Audit Log ของการส่งเขียนใน transaction เดียวกัน (AC-02)
- [x] Technician ส่งไม่ได้ Customer ถูกปฏิเสธ (AC-11, AC-03)
- [x] contract ใน `packages/contracts` และ OpenAPI อัปเดต
- [x] เทสต์: สิทธิ์แบบ matrix, อีกร้านเข้าถึงไม่ได้, ส่งจากสถานะอื่นถูกปฏิเสธโดยไม่เกิดอะไรเลย, ฉบับใหม่แทนฉบับเดิม และ error กลาง transaction ไม่เหลืออะไร
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (16 ธ.ค. 2569): [`quotations.integration-spec.ts`](../../../apps/api/test/quotations.integration-spec.ts), integration, unit, API e2e, lint และ depcruise เพิ่ม route ใน smoke test แล้วแต่ยังไม่ได้รัน smoke ยังไม่ได้ merge หรือ deploy ไม่มี migration ใหม่ และไม่มีการเปลี่ยนสต็อก

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- route คือ `GET` และ `POST /api/work-orders/{id}/quotations` ทั้งสองคืนรายการทุกฉบับ ใหม่สุดก่อน
- รายการ `PART` ไม่กรอกคำอธิบายจะใช้ชื่อ Part ส่วน `LABOR` ต้องกรอกทั้งคำอธิบายและราคา
- ใบละไม่เกิน 50 รายการ
- schema ไม่มีลำดับของรายการ จึงเรียงค่าแรงก่อน Part แล้วตามคำอธิบาย ไม่ใช่ตามลำดับที่กรอก ถ้าต้องการลำดับที่กรอกต้องเพิ่มคอลัมน์ด้วย migration
- การส่งไม่ใช้ `Idempotency-Key` ตาม [spec](../spec.md#การตัดสินใจที่เอกสารต้นทางยังไม่ได้กำหนด) กดส่งซ้ำจะได้ฉบับใหม่ที่แทนฉบับก่อน

ส่งต่อให้ [ตั๋ว 03](03-approval-and-rejection.md): การยกเลิก Work Order ไม่เปลี่ยนใบ `SENT` การตอบจึงต้องตรวจสถานะของ Work Order ใต้ lock ด้วย ไม่ใช่ดูแค่สถานะและวันหมดอายุของใบ
