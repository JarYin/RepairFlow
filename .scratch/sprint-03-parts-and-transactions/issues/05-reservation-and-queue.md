# 05: Reservation, Part Request และการจัดสรรคิว

**Blocked by:** 02, 04

**Status:** ready-for-human

ไม่มี route สำหรับจอง เพราะการจองเกิดจาก Approval ใน Sprint 4 เทสต์เรียก service ของ `inventory` โดยตรง

- [ ] service จองหลายรายการให้ Work Order ใน transaction ของผู้เรียก ล็อก `stock_levels` เรียงตาม `part_id`
- [ ] ของไม่พอ จองเท่าที่มีและสร้าง Part Request เฉพาะส่วนที่ขาด ตาม[ตัวอย่างการจอง](../../../docs/architecture.md#การแย่งอะไหล่) และบอกผู้เรียกว่ามีของขาดหรือไม่
- [ ] ทุก movement ที่เพิ่ม Available จัดสรรให้คิวของ Part นั้นตามลำดับ ใน transaction เดียวกัน โดยหัวคิวได้เท่าที่มีก่อน
- [ ] การจัดสรรสร้าง Reservation ที่ชี้ `part_request_id`, เขียน `RESERVE` และปิด Part Request เป็น `FULFILLED` เมื่อครบ
- [ ] `inventory` ประกาศ port และ `work-orders` implement เพื่อเขียน Notification ถึง Technician ที่รับมอบหมาย หรือ Owner ถ้าไม่มี ใน transaction เดียวกัน (AC-19)
- [ ] เทสต์: สองการจองพร้อมกันต่อชิ้นสุดท้าย ได้ Reservation หนึ่งงาน อีกงานได้ Part Request และ Available ไม่ติดลบ
- [ ] เทสต์: `RECEIPT` พร้อมกับการจอง ไม่แซงคิว
- [ ] เทสต์: error ตอนเขียน Notification แล้ว rollback ทั้ง `RECEIPT`
- [ ] เทสต์: จอง Part ของร้านอื่นไม่ได้ และยอดตรงกับ Stock Movement
