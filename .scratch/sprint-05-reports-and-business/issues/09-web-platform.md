# 09: หน้า Platform Admin

**Blocked by:** 05, 08

**Status:** ready-for-agent

หน้า `/platform` ไม่มี wireframe ให้ใช้ component เดิมใน `components/ui`

- [ ] รายชื่อร้านพร้อมตัวเลขรวม ค้นหาและกรองได้ ค่าที่เลือกอยู่ใน URL
- [ ] ปุ่มระงับและเปิดร้านให้กรอกเหตุผลและยืนยันชื่อร้านก่อน ไม่แสดงกับบัญชีอ่านอย่างเดียว
- [ ] หน้า Audit Log ของ platform
- [ ] layout ของ platform ไม่มีลิงก์ไปหน้าของร้าน และหน้าบอกว่าอ่านข้อมูลงานซ่อมไม่ได้
- [ ] session หมดแล้วกลับไป `/platform/login` และ refresh ใช้ route ของ platform ไม่ใช่ของร้าน (`lib/api.ts` และ `use-load.ts` ตอนนี้ผูกกับ route ของร้าน)
- [ ] ล็อกอินเป็นพนักงานและ Platform Admin ใน browser เดียวกันได้โดยไม่ทับ session กัน
- [ ] E2E: Platform Admin ระงับร้าน พนักงานและ Customer เห็นหน้าร้านถูกระงับของตั๋ว 05 แล้วเปิดร้านกลับมาใช้ได้
- [ ] merge และ deploy

## Comments
