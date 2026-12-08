# 10: อะไหล่เสียในคลัง ตรวจ ตัดทิ้ง และปรับยอด

**Blocked by:** 05

**Status:** ready-for-human

ทุกอย่างในตั๋วนี้เป็นของ Owner เท่านั้น ตาม[ตารางสิทธิ์](../../../docs/architecture.md#authentication-และ-authorization)

- [ ] `MARK_DEFECTIVE` จาก Available ต้องระบุ `STORE_DAMAGE` หรือ `DOA`
- [ ] `INSPECT_PASS` และ `INSPECT_FAIL` จาก Quarantine
- [ ] `SCRAP` จาก Quarantine หรือ Defective ต้องระบุเหตุผล
- [ ] `COUNT_ADJUST` เพิ่มหรือลด Available ต้องระบุเหตุผล และลดจนติดลบไม่ได้
- [ ] ทางที่เพิ่ม Available จัดสรรให้คิว
- [ ] เมนู Actions บนหน้า `/parts` ตาม [wireframe](../../../docs/wireframes/inventory.md)
- [ ] เทสต์ของทุกชนิด รวมกรณียอดไม่พอ, สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้
