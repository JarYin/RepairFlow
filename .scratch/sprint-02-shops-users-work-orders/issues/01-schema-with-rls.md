# 01: Schema, RLS และสิทธิ์ของ app_tenant

**Blocked by:** None

**Status:** ready-for-human

- [ ] ทุกตารางของ Shop มี shop_id, primary key (shop_id, id), composite foreign key, ENABLE และ FORCE RLS
- [ ] shops เห็นเฉพาะร้านตน และ app_tenant แก้หรือลบไม่ได้
- [ ] audit_logs และ status_history ไม่มีสิทธิ์ UPDATE, DELETE
- [ ] shop_id_for_slug คืนเฉพาะ id
- [ ] API ปฏิเสธการทำงานเมื่อ role ที่ต่อเป็น superuser หรือมี BYPASSRLS
- [ ] เทสต์ RLS กับ Postgres จริง

## Comments
