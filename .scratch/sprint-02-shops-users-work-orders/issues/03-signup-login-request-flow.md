# 03: สมัครร้าน ล็อกอิน และลำดับการทำงานของ request

**Blocked by:** 01, 02

**Status:** ready-for-human

- [ ] สมัครร้านได้ Owner และ recovery codes พร้อมตัวจำกัดต่อ IP และต่อวัน
- [ ] access JWT 10 นาทีมี aud, refresh token หมุนทุกครั้ง เก็บ hash และเพิกถอนทั้ง session เมื่อใช้ซ้ำ
- [ ] cookie เป็น httpOnly, Secure, SameSite=Strict และ refresh จำกัด path
- [ ] request ที่แก้ข้อมูลตรวจ Origin และ CSRF token
- [ ] ทุก request ตรวจ session, บทบาท และการระงับร้านใน transaction เดียวกับงาน
- [ ] ล็อกอินผิดซ้ำถูกล็อก

## Comments
