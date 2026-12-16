# 11: หน้า Customer Portal

**Blocked by:** 10

**Status:** ready-for-agent

ตาม [wireframe Customer Portal](../../../docs/wireframes/customer-portal.md)

- [ ] layout ของ Customer แยกจากเมนูพนักงาน มี Notification
- [ ] รายการงานของฉันแยกตาม Device และหน้ารายละเอียดงานพร้อม Status History
- [ ] Quotation พร้อมรายการและยอด ปุ่ม Approve และ Reject แสดงเฉพาะใบที่ส่งแล้ว ยังไม่หมดอายุ และยังไม่ตอบ (AC-12, AC-17)
- [ ] กดซ้ำส่ง `Idempotency-Key` เดิม และ error แสดงข้อความโดยข้อมูลเดิมไม่เปลี่ยน
- [ ] URL งานของคนอื่นแสดงไม่พบข้อมูล (AC-04)
- [ ] E2E: Customer ล็อกอินหลังงานเปลี่ยนสถานะ เห็นสถานะและ Status History ตรงกับที่พนักงานบันทึก แล้วอนุมัติ Quotation (ตารางปัญหาข้อ 1)
- [ ] merge และ deploy

## Comments
