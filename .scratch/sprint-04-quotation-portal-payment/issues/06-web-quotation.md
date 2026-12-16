# 06: หน้าจอ Quotation และการบันทึกแทน

**Blocked by:** 03

**Status:** ready-for-agent

ส่วน C ของ[รายละเอียด Work Order](../../../docs/wireframes/work-order-detail.md)

- [ ] รายการ Quotation ทุกฉบับพร้อมสถานะ ยอด วันหมดอายุ รายการ และประวัติการตัดสินใจ
- [ ] ฟอร์มออก Quotation: ค่าแรง, เลือก Part พร้อมจำนวนและราคาที่แก้ได้, เพิ่มแถว, วันหมดอายุ แสดงเฉพาะ Owner และ Receptionist ในสถานะที่ส่งได้
- [ ] ฉบับที่ส่งแล้วไม่มีปุ่มแก้ และ Superseded หรือหมดอายุแล้วไม่มีปุ่มตอบ (AC-12, AC-17)
- [ ] บันทึกคำตอบแทน Customer พร้อมช่องทาง ส่ง `Idempotency-Key` เดียวกันเมื่อกดซ้ำ (AC-13, AC-06)
- [ ] error ของ Approval แสดงข้อความตามสาเหตุ และหน้ากลับมาแสดงข้อมูลเดิม (AC-14, AC-17)
- [ ] หลัง Approval หน้าแสดงสถานะใหม่และยอด Reserved หรือ Part Request (AC-15, AC-16)
- [ ] E2E: Receptionist ส่ง Quotation, บันทึกแทนว่าอนุมัติ และงานเป็น IN_PROGRESS
- [ ] merge และ deploy

## Comments
