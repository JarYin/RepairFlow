# 02: `RECEIPT`, Stock Movement และการตรวจยอด

**Blocked by:** 01

**Status:** ready-for-human

- [ ] มีจุดเดียวใน `inventory` ที่ย้ายยอดระหว่างสถานะ โดยเขียน `stock_levels`, Stock Movement และ Audit Log ใน transaction เดียวกัน movement ชนิดอื่นใช้จุดเดียวกันนี้
- [ ] การย้ายยอดเป็น conditional update ตาม [ADR-0005](../../../docs/adr/0005-stock-buckets-reservation-and-conditional-update.md) ถ้ายอดต้นทางไม่พอ ตอบ 409 และไม่มีอะไรเปลี่ยน
- [ ] `RECEIPT` เข้า Available หรือ Quarantine พร้อมต้นทุนต่อหน่วย และเขียนทับ `parts.unit_cost_satang` เฉพาะ Owner
- [ ] ฟังก์ชันตรวจยอดตาม[กติกาใน ERD](../../../docs/erd.md#inventory) คืนรายการ Part และสถานะที่ไม่ตรง และ helper ของเทสต์เรียกใช้ได้หลังทุกกรณี
- [ ] อ่านประวัติ Stock Movement แบบแบ่งหน้า กรองตาม Part ได้ เฉพาะ Owner
- [ ] ฟอร์ม `RECEIPT` และแท็บ Stock Movements บนหน้า `/parts`
- [ ] เทสต์: error กลาง transaction แล้ว rollback ทั้งยอด, movement และ Audit Log
- [ ] เทสต์: อีกร้านเข้าถึงไม่ได้ และสิทธิ์แบบ matrix
