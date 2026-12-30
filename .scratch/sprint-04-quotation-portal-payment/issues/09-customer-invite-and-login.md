# 09: ลิงก์เชิญ Customer และการล็อกอินของ Customer

**Blocked by:** 01

**Status:** ready-for-human

ใช้กลไกลิงก์เชิญ, หน้า `/s/:shopSlug/access` และ `/s/:shopSlug/login` ที่มีแล้วจาก Sprint 2 ตาม [ADR-0003](../../../docs/adr/0003-per-shop-user-accounts.md) และ [ADR-0004](../../../docs/adr/0004-jwt-in-httponly-cookies-checked-against-db.md)

- [x] Owner และ Receptionist ออกลิงก์เชิญให้ Customer ที่ยังไม่มี User: สร้าง `users` บทบาท `CUSTOMER` ที่ชี้ `customer_id`, `login_id` เป็นเบอร์โทร และ `status = 'INVITED'`
- [x] ออกลิงก์ใหม่ให้ Customer ที่ยัง `INVITED` ได้ และลิงก์เดิมใช้ไม่ได้ ลิงก์ reset ของ Customer ออกได้แบบเดียวกัน
- [x] Customer รับลิงก์ ตั้งรหัสผ่าน และล็อกอินแล้วไปหน้า Portal ไม่ใช่หน้าของพนักงาน
- [x] ทุก route ของพนักงานปฏิเสธบทบาท `CUSTOMER` เทสต์แบบ matrix ทุก controller ที่มีอยู่
- [x] หน้ารายการ User ของพนักงานยังไม่แสดง Customer
- [x] Audit Log ของการออกลิงก์
- [x] รายละเอียด Work Order แสดงว่า Customer มี User หรือไม่ และปุ่มเชิญ (ส่วน A)
- [x] เทสต์: ลิงก์ใช้ครั้งเดียว หมดอายุ, เบอร์ซ้ำกับ `login_id` เดิมในร้านถูกปฏิเสธ, อีกร้านเข้าถึงไม่ได้
- [x] เพิ่ม route ใน smoke test
- [x] merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (20 ธ.ค. 2569): [`customer-access.integration-spec.ts`](../../../apps/api/test/customer-access.integration-spec.ts) (28 เทสต์), [`customer-role.integration-spec.ts`](../../../apps/api/test/customer-role.integration-spec.ts), E2E ของ Playwright ใน `shops.spec.ts` และ smoke ของ route ใหม่ ไม่มี migration ใหม่ เพราะ `users.customer_id` และ `CHECK` มีมาตั้งแต่ 0001 (เพิ่มแค่คอลัมน์ใน Drizzle table) ยังไม่ได้ merge หรือ deploy

สิ่งที่ทำ:

- route เดียว `POST /api/customers/{id}/access-link` (201, Owner และ Receptionist) ตอบ `{ user, link }` แบบเดียวกับเชิญพนักงาน ไม่มี User ก็สร้าง `CUSTOMER` ที่ `INVITED` พร้อมลิงก์ `INVITE` ถ้ามี User ที่ `INVITED` ก็ออกลิงก์ `INVITE` ใหม่ ถ้า `ACTIVE` ออกลิงก์ `RESET` ลิงก์เดิมของ User นั้นหมดอายุทันที (ใช้ `writeLink` เดิมของ Sprint 2) ลิงก์เชิญอายุ 72 ชั่วโมงและ reset 24 ชั่วโมงเหมือนพนักงาน
- ต้องตั้งรหัสผ่านและล็อกอินใช้ `POST /api/auth/access-link` เดิม ซึ่งสร้าง session ของ `CUSTOMER` ได้อยู่แล้ว ฝั่งเว็บเปลี่ยนให้หลังรับลิงก์และหลังล็อกอิน Customer ไปที่ `/portal` และพนักงานไป `/work-orders` หน้า staff ส่ง Customer กลับ `/portal` และหน้า `/portal` ส่งพนักงานกลับ หน้า `/portal` เป็นหน้าว่างที่ตั๋ว 11 จะมาแทน
- `GET /api/work-orders/{id}` เพิ่ม `customerUser` (`null` หรือ `{ status }`) และ `allowed.inviteCustomer` หน้า Work Order แสดงสถานะ User ของ Customer ปุ่มเชิญ (หรือออกลิงก์ใหม่ หรือ reset) และกล่องลิงก์ที่แสดงครั้งเดียว
- Audit Log: `user.invited` ตอนสร้าง User และ `user.access_link_issued` (บอก `purpose`) ทุกครั้งที่ออกลิงก์ ไม่เก็บ token มีเทสต์ตรวจ
- เทสต์ matrix: [`customer-role.integration-spec.ts`](../../../apps/api/test/customer-role.integration-spec.ts) อ่าน route ของทุก controller จาก Nest (ไม่ต้องจำมาเพิ่มเอง) แล้วยิงด้วย session ของ Customer ต้องได้ 403 ยกเว้น route ที่เป็นของตนเอง (`auth/me`, `auth/logout`, Notification ของตน) route ใหม่ที่ไม่ปฏิเสธ Customer จะทำให้เทสต์นี้ล้ม ถ้า route ใหม่รับ body ต้องเพิ่ม body ที่ผ่าน validation ในตาราง `BODIES` ของเทสต์ ไม่งั้นได้ 400 และเทสต์ล้ม
- ที่เทสต์นี้เจอและแก้: `POST /work-orders/{id}/parts/issues`, `.../returns` และ `.../defects` ค้น Work Order ก่อนตรวจสิทธิ์ Customer จึงได้ 404 แทน 403 (บอกได้ว่า Work Order id นั้นมีหรือไม่) เพิ่มการปฏิเสธ Customer ก่อนค้น

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- `login_id` ของ Customer คือเบอร์โทรที่ตัดช่องว่าง ขีด จุด และวงเล็บ (`081-234 5678` เป็น `0812345678`) ต้องเป็นตัวเลข 6–20 ตัว นำหน้าด้วย `+` ได้ ถ้าไม่ผ่านตอบ 409 `CUSTOMER_PHONE_INVALID` Customer ต้องพิมพ์ชื่อผู้ใช้ตามรูปที่ตัดแล้ว หน้าล็อกอินไม่แปลงให้ ถ้าแปลงเมื่อล็อกอินจะต้องนับจำนวนครั้งที่ผิดตามชื่อที่แปลงแล้วด้วย เลยยังไม่ทำ
- เบอร์ซ้ำกับ `login_id` ใด ๆ ในร้าน (Customer อื่นหรือพนักงาน) ตอบ 409 `LOGIN_ID_TAKEN` เบอร์ซ้ำข้ามร้านได้ ตาม ADR-0003 งานของ Customer สองคนที่ใช้เบอร์เดียวกันจึงเชิญได้คนเดียวต่อร้าน
- ยังไม่มีหน้าแก้ข้อมูล Customer ดังนั้น Customer ที่เปิดงานโดยไม่ใส่เบอร์เชิญไม่ได้ (บันทึกเป็นข้อจำกัดใน architecture.md) ถ้าต้องการให้ใส่เบอร์ตอนเชิญได้ต้องเพิ่มเป็นตั๋วใหม่
- ไม่มี route ปิดหรือเปิด User ของ Customer (`PATCH /users/{id}` และ `/users/{id}/access-link` ของพนักงานยังตอบ 404 กับ Customer) จึงไม่มีทางเกิดสถานะ `DISABLED` ของ Customer ผ่าน API ส่วนที่รองรับไว้ (ตอบ 409 `USER_DISABLED`) มีเทสต์ที่แก้ฐานข้อมูลตรง
- `customers` เรียก `users` เพิ่ม (ไม่มีวงจร depcruise ผ่าน) แก้ตารางโมดูลและตารางสิทธิ์ใน architecture.md และเอาป้าย `[ไม่ระบุ]` เรื่องลิงก์เชิญของ Owner ออกจาก wireframe
- สองคนกดเชิญ Customer คนเดียวกันพร้อมกัน คนที่สองจะได้ 409 `LOGIN_ID_TAKEN` (ชนที่ `UNIQUE` ของ User) ไม่ได้ลิงก์ซ้ำ ไม่ได้ทำให้ถึงขั้นเสียหาย แต่ข้อความอาจแปลกเล็กน้อย

จุดที่เจ้าของโปรเจกต์ควรอ่าน:

- `UsersService.issueCustomerLink` และ `CustomersService.issueAccessLink` เพราะเป็นการสร้างบัญชีที่ผูกกับเบอร์โทรซึ่งไม่ได้ยืนยันด้วย OTP (ADR-0003) ใครที่ถือลิงก์ก่อนเป็นคนตั้งรหัสผ่าน ร้านต้องส่งลิงก์ให้ถูกคน
- หน้าเว็บ `/portal` เป็นหน้าว่างชั่วคราว ให้ดูว่าข้อความและโครง header พอใช้ก่อนตั๋ว 11

Merge ใน [PR #13](https://github.com/JarYin/RepairFlow/pull/13) และ deploy สำเร็จเมื่อ 28 ธ.ค. 2569 ([ผล deploy](https://github.com/JarYin/RepairFlow/actions/runs/52328229059)) เจ้าของโปรเจกต์ยืนยันว่าอ่านโค้ดของตั๋วนี้แล้วเมื่อ 28 ธ.ค. 2569
