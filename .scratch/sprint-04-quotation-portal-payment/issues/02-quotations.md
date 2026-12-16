# 02: ออก ส่ง และแทนฉบับของ Quotation

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] Owner และ Receptionist ส่ง Quotation ที่มีรายการค่าแรงและ Part ได้ ใบเกิดเป็น `SENT` ทันที เก็บคำอธิบายและราคาเป็น snapshot และคำนวณ `total_satang` ฝั่ง server (AC-11)
- [ ] ราคา Part เริ่มจาก `parts.unit_price_satang` และพนักงานแก้ได้ก่อนส่ง Part ต้องเป็นของร้านเดียวกัน
- [ ] วันหมดอายุเป็นวันที่ หมดเมื่อจบวันตาม timezone ของ Shop และห้ามเป็นวันที่ผ่านมาแล้ว
- [ ] ส่งได้จาก DIAGNOSING และ IN_PROGRESS ซึ่งเปลี่ยน Work Order เป็น WAITING_FOR_APPROVAL ใน transaction เดียวกัน ผ่าน method ของ `work-orders` ที่รับเฉพาะ transition แบบ `quotation` (AC-11)
- [ ] ส่งจาก WAITING_FOR_APPROVAL คือออกฉบับใหม่: ใบ `SENT` เดิมเป็น `SUPERSEDED` และชี้ `superseded_by_quotation_id` ใน transaction เดียวกัน สถานะงานไม่เปลี่ยน (AC-12)
- [ ] ไม่มี route แก้หรือลบ Quotation (AC-12)
- [ ] อ่านรายการ Quotation ของงานพร้อมสถานะ วันหมดอายุ และว่าหมดอายุแล้วหรือไม่ พนักงานทุกบทบาทอ่านได้
- [ ] Status History และ Audit Log ของการส่งเขียนใน transaction เดียวกัน (AC-02)
- [ ] Technician ส่งไม่ได้ Customer ถูกปฏิเสธ (AC-11, AC-03)
- [ ] contract ใน `packages/contracts` และ OpenAPI อัปเดต
- [ ] เทสต์: สิทธิ์แบบ matrix, อีกร้านเข้าถึงไม่ได้, ส่งจากสถานะอื่นถูกปฏิเสธโดยไม่เกิดอะไรเลย, ฉบับใหม่แทนฉบับเดิม และ error กลาง transaction ไม่เหลืออะไร
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments
