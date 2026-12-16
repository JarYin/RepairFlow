# 08: หน้าจอ Payment, คืนเครื่อง และ Customer Contact Task

**Blocked by:** 04, 05

**Status:** ready-for-agent

ส่วน E และ F ของ[รายละเอียด Work Order](../../../docs/wireframes/work-order-detail.md)

- [ ] ส่วน F: ยอด Quotation ที่อนุมัติ, รายการ Payment, Outstanding Balance และยอดที่ร้านต้องคืนเมื่อติดลบ
- [ ] ฟอร์ม Payment แสดงเฉพาะ Owner และ Receptionist เมื่อบันทึกได้ ส่ง `Idempotency-Key` เดียวกันเมื่อกดซ้ำ (AC-29, AC-06)
- [ ] ปุ่ม DELIVERED แสดงเมื่อ API ยอมให้ และไม่แสดงให้ Technician (AC-31, AC-35)
- [ ] ส่วน E: Notification ที่ส่งแล้ว หรือ Task ที่เปิดอยู่พร้อมฟอร์มบันทึกช่องทาง (AC-27, AC-28)
- [ ] ตัวกรองงานที่มี Task ค้างในรายการ Work Order (ตัดได้ถ้าไม่ทัน)
- [ ] E2E: Receptionist รับเงินสองครั้ง, บันทึกการติดต่อ Customer ที่ไม่มี User และคืนเครื่อง
- [ ] merge และ deploy

## Comments
