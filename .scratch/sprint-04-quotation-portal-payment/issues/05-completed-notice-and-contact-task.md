# 05: แจ้ง Customer ตอน COMPLETED และ Customer Contact Task

**Blocked by:** 01

**Status:** ready-for-agent

- [ ] เปลี่ยนเป็น COMPLETED แล้วเขียนการแจ้ง Customer ใน transaction เดียวกัน: Notification ถ้า Customer มี User ที่ `ACTIVE` หรือ Customer Contact Task ถ้าไม่มี (AC-27, Q6)
- [ ] User ของ Customer ที่ยังเป็น `INVITED` หรือ `DISABLED` นับว่าไม่มี User จึงได้ Task
- [ ] `work-orders` เรียก `notifications` และ `users` ตามกราฟโมดูล ไม่ query ตารางของโมดูลอื่น
- [ ] Owner และ Receptionist ปิด Task โดยบันทึกช่องทางและผู้ติดต่อ Technician อ่านได้อย่างเดียว ปิดซ้ำไม่ได้ (AC-28)
- [ ] อ่าน Task ของงาน และกรองรายการ Work Order ที่มี Task เปิดค้าง
- [ ] Audit Log ของการปิด Task
- [ ] เทสต์: Customer มี User ได้ Notification และไม่เกิด Task, ไม่มี User ได้ Task, การเปลี่ยนเป็น COMPLETED ล้มเหลวกลาง transaction ไม่เกิดทั้งสองอย่าง (ตารางปัญหาข้อ 5)
- [ ] เทสต์: สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้
- [ ] อัปเดตป้าย Q6 ใน wireframe, ERD และ GLOSSARY
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments
