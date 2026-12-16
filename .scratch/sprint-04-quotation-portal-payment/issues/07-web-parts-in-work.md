# 07: หน้าจอ Issue คืนของ อะไหล่เสีย และซ่อมต่อ

**Blocked by:** 03

**Status:** ready-for-agent

ส่วน D ของ[รายละเอียด Work Order](../../../docs/wireframes/work-order-detail.md) ใช้ route ที่มีแล้วจาก[ตั๋ว 07 และ 09 ของ Sprint 3](../../sprint-03-parts-and-transactions/issues/) ตั๋วนี้ไม่เพิ่ม API ถ้าต้องเพิ่มให้เปลี่ยนเป็น `ready-for-human`

- [ ] ตาราง Part ของงาน: ต้องการ, Reserved, Part Request และ Issued
- [ ] เลือกหลายแถวแล้ว Issue ด้วยปุ่มเดียว ส่ง `Idempotency-Key` เดียวกันเมื่อกดซ้ำ (AC-21, AC-22, AC-06)
- [ ] คืนของที่ไม่ใช้ (AC-23) และบันทึกอะไหล่เสียพร้อมเหตุผล หมายเหตุ และติ๊กต้องการชิ้นทดแทน (AC-24, AC-25)
- [ ] ปุ่ม WAITING_FOR_PARTS → IN_PROGRESS แสดงเมื่อไม่มี Part Request ที่ `QUEUED` (AC-20)
- [ ] ปุ่มแสดงเฉพาะ Owner และ Technician ที่รับมอบหมาย ในสถานะที่ API ยอมรับ
- [ ] error แสดงข้อความและข้อมูลเดิม ไม่มีผลสำเร็จบางส่วน
- [ ] E2E: Technician Issue สองรายการ แจ้งเสียพร้อมขอชิ้นทดแทน และคืนของที่เหลือ
- [ ] merge และ deploy

## Comments
