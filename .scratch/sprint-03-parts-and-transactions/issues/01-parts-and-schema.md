# 01: Schema ของคลัง, รายการ Part และหน้ายอด

**Blocked by:** None

**Status:** resolved

เส้นแรกที่วิ่งจากฐานข้อมูลถึงหน้าเว็บบน production: Owner เพิ่ม Part แล้วพนักงานเห็นยอดทั้ง 5 สถานะ

- [x] migration `0002` สร้าง `parts`, `stock_levels`, `reservations`, `part_requests`, `stock_movements` ตาม [ERD](../../../docs/erd.md#inventory) โดยยังไม่มีคอลัมน์ `quotation_item_id` และไม่แก้ตารางเดิม
- [x] ทุกตารางมี primary key และ composite foreign key ตาม `shop_id`, `ENABLE` และ `FORCE` RLS
- [x] `CHECK >= 0` ทุกยอด และ `CHECK` ของ `reservations` ตาม ERD
- [x] `CHECK` คู่ `(movement_type, from_bucket, to_bucket)` และคอลัมน์ที่ต้องมีของทั้ง 12 ชนิด
- [x] `app_tenant` มีแค่ `SELECT`, `INSERT` บน `stock_movements`
- [x] โมดูล `inventory` พร้อม `inventory.tables.ts` เรียก `audit-logs` และผ่าน dependency-cruiser
- [x] สร้าง, แก้ และดูรายการ Part พร้อมค้นด้วยชื่อ เฉพาะ Owner ที่สร้างและแก้ได้ ทุกการเขียนมี Audit Log
- [x] การสร้าง Part สร้างแถว `stock_levels` ใน transaction เดียวกัน
- [x] Receptionist และ Technician ดูยอดได้โดยไม่เห็นต้นทุน Customer ถูกปฏิเสธ
- [x] contract อยู่ใน `packages/contracts` และ OpenAPI อัปเดต
- [x] หน้า `/parts` แท็บ Stock ตาม [wireframe](../../../docs/wireframes/inventory.md) และเมนู Parts
- [x] เทสต์ RLS, อีกร้านเข้าถึงไม่ได้ และสิทธิ์แบบ matrix
- [x] merge และ deploy ขึ้น production ผ่าน

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง merge และ deploy ผ่านเมื่อ 15 ธ.ค. 2569 พร้อมตั๋ว 02–12 ใน [PR #8](https://github.com/JarYin/RepairFlow/pull/8)

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- `movement_shape` บังคับเพิ่มจาก ERD ว่า `VENDOR_RESOLVE` แบบ `REPLACED` และ `REPAIRED` เข้า Available ส่วน `CREDIT` ออกภายนอก ตาม[ตั๋ว 11](11-vendor.md)
- "แก้ชื่อกับราคาได้" ตีความว่าแก้ได้ทั้งต้นทุนและราคาขาย ฟอร์มแก้ส่งเฉพาะช่องที่เปลี่ยน จึงไม่เขียนทับต้นทุนที่ใหม่กว่า
