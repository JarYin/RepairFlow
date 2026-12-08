# 04: โมดูล `notifications`

**Blocked by:** 01

**Status:** ready-for-agent

มีเฉพาะ `notifications` ส่วน `customer_contact_tasks` อยู่ Sprint 4 กฎตาม [ADR-0006](../../../docs/adr/0006-in-app-notifications-only.md)

- [ ] ตาราง `notifications` พร้อม RLS และ composite foreign key
- [ ] service สำหรับเขียน Notification ใน transaction ที่เปิดอยู่ และโมดูลไม่เรียกโมดูลอื่น
- [ ] User อ่าน, นับที่ยังไม่อ่าน และทำเครื่องหมายอ่านแล้ว ได้เฉพาะของตัวเอง
- [ ] เมนู Notifications พร้อมจำนวนที่ยังไม่อ่าน ดึงตอนเปิดหน้าและตอนกลับมาที่แท็บ ไม่มี polling
- [ ] เทสต์: อ่านของ User อื่นและของร้านอื่นไม่ได้
- [ ] เจ้าของโปรเจกต์อ่าน migration ของ RLS ตาม[กติกาการใช้ AI](../../../docs/roadmap.md#การใช้-ai)
