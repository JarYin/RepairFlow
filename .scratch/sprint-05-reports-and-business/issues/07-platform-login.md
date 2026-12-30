# 07: ล็อกอินของ Platform Admin

**Blocked by:** 06

**Status:** ready-for-human

Platform Admin ล็อกอินที่ `/platform/login` โดย token ของร้านกับของ platform ใช้แทนกันไม่ได้ ([ADR-0004](../../../docs/adr/0004-jwt-in-httponly-cookies-checked-against-db.md), [การตัดสินใจใน spec](../spec.md#platform-admin))

- [ ] โมดูล `platform` มี pool ของ `PLATFORM_DATABASE_URL` แยกจากของร้าน และปฏิเสธการทำงานถ้า role เป็น superuser หรือมี `BYPASSRLS`
- [ ] ไม่ตั้ง `PLATFORM_DATABASE_URL`: route ของ platform ตอบ 503 และส่วนของร้านทำงานปกติ
- [ ] ล็อกอิน, refresh, ออกจากระบบ และ `me` ใต้ `/api/platform/auth` กฎเดียวกับของร้าน: access 10 นาที, refresh หมุนทุกครั้งและเพิกถอนทั้ง session เมื่อใช้ซ้ำ, cookie httpOnly `SameSite=Strict`, ตรวจ `Origin` และ CSRF
- [ ] `aud` เป็น `repairflow:platform` และ cookie คนละชื่อกับของร้าน จำกัด path ที่ `/api/platform` ยกเว้น CSRF cookie ที่หน้าเว็บต้องอ่านได้
- [ ] ตรวจ session และบัญชีจาก DB ทุก request
- [ ] ล็อกอินผิดครบจำนวนแล้วล็อกตาม `failed_login_count` และ `locked_until` และข้อความไม่บอกว่ามีชื่อนั้นหรือไม่
- [ ] โค้ดเข้ารหัสและลงลายเซ็นที่ใช้ร่วมกับ `auth` ย้ายไปไฟล์กลางนอกโมดูล ไม่คัดลอก และ `platform` ไม่ import `auth`
- [ ] ล็อกอินสำเร็จเขียน `platform_audit_logs` ใน transaction เดียวกัน โดยเลือกว่าโมดูลใดเป็นเจ้าของตารางนี้ (ERD ให้ `audit-logs` แต่โมดูลนั้นเขียนผ่าน transaction ของร้านเท่านั้น) แล้วแก้ ERD ให้ตรง
- [ ] เทสต์: token ของร้านเรียก route ของ platform ได้ 401 และกลับกัน แม้ใส่ใน cookie ของอีกฝั่ง
- [ ] เทสต์: refresh ซ้ำ, ล็อกบัญชี, CSRF และ `Origin` ผิด
- [ ] เทสต์ที่อ่านทุก route จาก Nest (`customer-role`) รองรับ route ของ platform โดยไม่ข้ามเงียบ ๆ
- [ ] หน้า `/platform/login` แยก layout จากของร้าน
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments
