# 03: สมัครร้าน ล็อกอิน และลำดับการทำงานของ request

**Blocked by:** 01, 02

**Status:** resolved

- [x] สมัครร้านได้ Owner และ recovery codes พร้อมตัวจำกัดต่อ IP และต่อวัน
- [x] access JWT 10 นาทีมี aud, refresh token หมุนทุกครั้ง เก็บ hash และเพิกถอนทั้ง session เมื่อใช้ซ้ำ
- [x] cookie เป็น httpOnly, Secure, SameSite=Strict และ refresh จำกัด path
- [x] request ที่แก้ข้อมูลตรวจ Origin และ CSRF token
- [x] ทุก request ตรวจ session, บทบาท และการระงับร้านใน transaction เดียวกับงาน
- [x] ล็อกอินผิดซ้ำถูกล็อก

## Comments

ตรวจกับ Postgres ในเครื่อง (unit, integration, Playwright) เมื่อ 2026-12-07 ยังไม่ผ่าน CI และยังไม่อยู่บน production **รอเจ้าของโปรเจกต์อ่านทุกบรรทัดตาม Roadmap**

**ปิดเมื่อ 2026-12-08:** เจ้าของโปรเจกต์ยืนยันว่าอ่านโค้ดแล้ว หลังจากนั้นโค้ดผ่าน CI และขึ้น production แล้ว ([ตั๋ว 12](12-close-sprint-2.md))
