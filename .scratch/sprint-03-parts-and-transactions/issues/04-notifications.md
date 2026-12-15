# 04: โมดูล `notifications`

**Blocked by:** 01

**Status:** resolved

มีเฉพาะ `notifications` ส่วน `customer_contact_tasks` อยู่ Sprint 4 กฎตาม [ADR-0006](../../../docs/adr/0006-in-app-notifications-only.md)

- [x] ตาราง `notifications` พร้อม RLS และ composite foreign key
- [x] service สำหรับเขียน Notification ใน transaction ที่เปิดอยู่ และโมดูลไม่เรียกโมดูลอื่น
- [x] User อ่าน, นับที่ยังไม่อ่าน และทำเครื่องหมายอ่านแล้ว ได้เฉพาะของตัวเอง
- [x] เมนู Notifications พร้อมจำนวนที่ยังไม่อ่าน ดึงตอนเปิดหน้าและตอนกลับมาที่แท็บ ไม่มี polling
- [x] เทสต์: อ่านของ User อื่นและของร้านอื่นไม่ได้
- [x] เจ้าของโปรเจกต์อ่าน migration ของ RLS ตาม[กติกาการใช้ AI](../../../docs/roadmap.md#การใช้-ai)

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง เหลือข้อสุดท้ายซึ่งเป็นของเจ้าของโปรเจกต์: อ่าน [`0003_notifications.sql`](../../../apps/api/drizzle/0003_notifications.sql) จึงเปลี่ยน Status เป็น `ready-for-human` ยังไม่ได้ deploy

สำหรับ[ตั๋ว 05](05-reservation-and-queue.md): เรียก `NotificationsService.notify({ recipientUserIds, workOrderId?, eventType, body })` ใน transaction ที่เปิดอยู่ ถ้าไม่มีผู้รับจะไม่เขียนอะไร

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- RLS แยกแค่ระหว่างร้าน ส่วน "เฉพาะของตัวเอง" บังคับที่ API อ่านหรือทำเครื่องหมายของ User อื่นได้ 404 รวมถึง Owner
- `app_tenant` แก้ได้เฉพาะคอลัมน์ `read_at` และลบ Notification ไม่ได้
- ทุกบทบาทรวม Customer ใช้ route เหล่านี้ได้กับของตัวเอง
- `work_order_id` เป็น null ได้ ส่วน `event_type` เป็นข้อความอิสระ ผู้เรียกเป็นคนกำหนด
- รายการแสดงหน้าละ 20 ใหม่สุดก่อน ทำเครื่องหมายทีละรายการ ไม่มีปุ่มอ่านทั้งหมด การทำซ้ำเก็บเวลาแรกไว้
- "ตอนเปิดหน้า" หมายรวมการเปลี่ยนหน้าในแอปด้วย (ดึงใหม่เมื่อ path เปลี่ยน)
- เพิ่มกฎ `no-calls-from-leaf-modules` ใน dependency-cruiser ให้ `notifications` และ `audit-logs` เรียกโมดูลอื่นไม่ได้ (`database` เรียกได้)

**เจ้าของโปรเจกต์ตรวจโค้ดแล้ว ผ่าน** (ยืนยันในแชตเมื่อ 15 ธ.ค. 2569)
