# 10: API ของ Customer Portal

**Blocked by:** 03, 09

**Status:** ready-for-human

- [ ] Customer อ่านรายการ Work Order ของตนเอง (ผ่าน Device ที่ `customer_id` ตรงกับ User) พร้อม Device, สถานะ, Promised Date และ Technician (AC-09)
- [ ] Customer อ่านรายละเอียดงาน, Status History และ Quotation ของตนเอง ไม่เห็นรูป Payment Outstanding Balance ต้นทุน และ Audit Log
- [ ] งานของ Customer อื่นตอบ 404 เหมือนไม่มีงานนั้น (AC-04)
- [ ] Customer ตอบ Quotation ของตนเองผ่าน service ของ[ตั๋ว 03](03-approval-and-rejection.md) ด้วย `channel = 'PORTAL'` และ `decided_by_customer_id` ของตนเอง พร้อม `Idempotency-Key` (AC-13, AC-06)
- [ ] งาน DELIVERED ยังเห็น Status History ครบ (AC-32)
- [ ] policy ของ Customer อยู่ใน policy function ของ `work-orders` และ `quotations`
- [ ] เทสต์: Customer A เรียก API ด้วย ID งาน, Quotation และ Device ของ Customer B ทุก route ถูกปฏิเสธและไม่เห็นข้อมูล (ตารางปัญหาข้อ 1)
- [ ] เทสต์: Customer ตอบใบที่หมดอายุ ตอบซ้ำ และตอบใบของคนอื่นไม่ได้ และอีกร้านเข้าถึงไม่ได้
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments
