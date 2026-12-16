# 09: ลิงก์เชิญ Customer และการล็อกอินของ Customer

**Blocked by:** 01

**Status:** ready-for-human

ใช้กลไกลิงก์เชิญ, หน้า `/s/:shopSlug/access` และ `/s/:shopSlug/login` ที่มีแล้วจาก Sprint 2 ตาม [ADR-0003](../../../docs/adr/0003-per-shop-user-accounts.md) และ [ADR-0004](../../../docs/adr/0004-jwt-in-httponly-cookies-checked-against-db.md)

- [ ] Owner และ Receptionist ออกลิงก์เชิญให้ Customer ที่ยังไม่มี User: สร้าง `users` บทบาท `CUSTOMER` ที่ชี้ `customer_id`, `login_id` เป็นเบอร์โทร และ `status = 'INVITED'`
- [ ] ออกลิงก์ใหม่ให้ Customer ที่ยัง `INVITED` ได้ และลิงก์เดิมใช้ไม่ได้ ลิงก์ reset ของ Customer ออกได้แบบเดียวกัน
- [ ] Customer รับลิงก์ ตั้งรหัสผ่าน และล็อกอินแล้วไปหน้า Portal ไม่ใช่หน้าของพนักงาน
- [ ] ทุก route ของพนักงานปฏิเสธบทบาท `CUSTOMER` เทสต์แบบ matrix ทุก controller ที่มีอยู่
- [ ] หน้ารายการ User ของพนักงานยังไม่แสดง Customer
- [ ] Audit Log ของการออกลิงก์
- [ ] รายละเอียด Work Order แสดงว่า Customer มี User หรือไม่ และปุ่มเชิญ (ส่วน A)
- [ ] เทสต์: ลิงก์ใช้ครั้งเดียว หมดอายุ, เบอร์ซ้ำกับ `login_id` เดิมในร้านถูกปฏิเสธ, อีกร้านเข้าถึงไม่ได้
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments
