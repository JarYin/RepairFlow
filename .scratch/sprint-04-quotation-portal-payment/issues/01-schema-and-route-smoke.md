# 01: Schema ของ Sprint 4 และ smoke test ของ route ใหม่

**Blocked by:** None

**Status:** ready-for-human

ตั๋วแรกที่ต้องขึ้น production ก่อนเริ่มตั๋วอื่น เพื่อให้ทุกตั๋วหลังจากนี้ merge ทีละตั๋วได้

- [x] migration `0005` สร้าง `quotations`, `quotation_items`, `approvals`, `payments`, `customer_contact_tasks` ตาม [ERD](../../../docs/erd.md#quotation-approval-และ-payment)
- [x] ทุกตารางมี composite foreign key ตาม `shop_id`, `ENABLE` และ `FORCE` RLS
- [x] `quotation_items`: `CHECK` ว่า `part_id` ต้องมีเมื่อ `kind = 'PART'` และไม่มีเมื่อ `LABOR`, `quantity > 0`, `unit_price_satang >= 0`
- [x] `approvals.quotation_id` เป็น `UNIQUE` และ `payments.amount_satang > 0`
- [x] เพิ่ม `quotation_item_id` ให้ `reservations` และ `part_requests` พร้อม foreign key และ `CHECK` ว่าต้องมี `quotation_item_id` หรือ `replaces_movement_id` อย่างใดอย่างหนึ่ง ([spec](../spec.md#การตัดสินใจที่เอกสารต้นทางยังไม่ได้กำหนด)) แถวเดิมบน production ไม่มี Reservation จึงไม่ต้องย้ายข้อมูล แต่ต้องตรวจก่อน migrate
- [x] `app_tenant` แก้ `approvals` และ `payments` ไม่ได้หลังเขียน (มีแค่ `SELECT`, `INSERT`)
- [x] โมดูล `quotations` และ `payments` ว่างพร้อม `*.tables.ts` และผ่าน dependency-cruiser ตาม[กราฟโมดูล](../../../docs/architecture.md#โมดูล)
- [x] smoke test หลัง deploy ตรวจว่า route ของ Sprint 3 และ 4 ตอบ 401 ไม่ใช่ 404 ([บทเรียน Sprint 3](../../../docs/sprints/sprint-03.md#สิ่งที่จะปรับใน-sprint-ถัดไป)) เพิ่ม route ของตั๋วถัดไปในไฟล์เดียวกันเมื่อตั๋วนั้น merge
- [x] เทสต์ RLS และอีกร้านเข้าถึงไม่ได้ทุกตารางใหม่
- [x] เทสต์ migration กับข้อมูลแบบ production ผ่าน
- [ ] merge เข้า `main` และ deploy ผ่าน

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (16 ธ.ค. 2569): integration, unit, API e2e, Playwright, smoke กับ stack ในเครื่อง, lint และ depcruise ยังไม่ได้ commit, merge หรือ deploy เจ้าของโปรเจกต์ต้องอ่านโค้ดทุกบรรทัดเพราะแตะ RLS และการเปลี่ยนสต็อก

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- `decision_channel` มี `PORTAL`, `PHONE`, `WALK_IN`, `OTHER` ตาม wireframe และ `payment_method` มี `CASH`, `BANK_TRANSFER`, `CARD`, `OTHER` เอกสารต้นทางไม่ได้กำหนด
- `app_tenant` แก้ `quotations` ได้เฉพาะคอลัมน์ผลของใบ (สถานะ, ใบที่มาแทน, การปฏิเสธ) `quotation_items` แก้ไม่ได้เลย และ `customer_contact_tasks` แก้ได้เฉพาะคอลัมน์ปิดงาน
- unique index ให้งานหนึ่งมีใบ `SENT` ได้ใบเดียว [ตั๋ว 02](02-quotations.md) จึงต้องเปลี่ยนใบเดิมเป็น `SUPERSEDED` ก่อนแทรกใบใหม่ แล้วค่อยตั้ง `superseded_by_quotation_id`
- ที่มาของ Reservation และ Part Request ต้องมีอย่างใดอย่างหนึ่งพอดี (`num_nonnulls = 1`) และ type `ReservationLine` บังคับแบบเดียวกัน
- เทสต์ของ Sprint 3 ที่จองตรงผ่าน service ใช้ helper `quoted()` ใน `support.ts` สร้างรายการ Quotation ให้

ที่เจอระหว่างทำ:

- migration นี้ล้มเหลวถ้าฐานมี Reservation หรือ Part Request เดิมอยู่ production ไม่มี แต่ฐาน local มีแถวจากเทสต์ จึงเปลี่ยนชื่อเป็น `repairflow_before_0005` แล้วสร้างใหม่
- Playwright เริ่ม API ไม่ขึ้นหนึ่งครั้ง รันใหม่แล้วผ่าน อาการเดียวกับใน [Sprint 3](../../../docs/sprints/sprint-03.md#bug-ที่น่าสนใจ)

