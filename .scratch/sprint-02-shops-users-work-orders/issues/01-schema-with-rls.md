# 01: Schema, RLS และสิทธิ์ของ app_tenant

**Blocked by:** None

**Status:** resolved

- [x] ทุกตารางของ Shop มี shop_id, primary key (shop_id, id), composite foreign key, ENABLE และ FORCE RLS
- [x] shops เห็นเฉพาะร้านตน และ app_tenant แก้หรือลบไม่ได้
- [x] audit_logs และ status_history ไม่มีสิทธิ์ UPDATE, DELETE
- [x] shop_id_for_slug คืนเฉพาะ id
- [x] API ปฏิเสธการทำงานเมื่อ role ที่ต่อเป็น superuser หรือมี BYPASSRLS
- [x] เทสต์ RLS กับ Postgres จริง

## Comments

ตรวจกับ Postgres ในเครื่อง (unit, integration, Playwright) เมื่อ 2026-12-07 ยังไม่ผ่าน CI และยังไม่อยู่บน production **รอเจ้าของโปรเจกต์อ่านทุกบรรทัดตาม Roadmap**

**ปิดเมื่อ 2026-12-08:** เจ้าของโปรเจกต์ยืนยันว่าอ่านโค้ดแล้ว หลังจากนั้นโค้ดผ่าน CI และขึ้น production แล้ว ([ตั๋ว 12](12-close-sprint-2.md))
