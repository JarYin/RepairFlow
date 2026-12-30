# 05: หน้าร้านถูกระงับ และเทสต์ทุกบทบาท

**Blocked by:** [Sprint 4 PR #13](https://github.com/JarYin/RepairFlow/pull/13)

**Status:** ready-for-agent

API ปฏิเสธ Suspended Shop ด้วย 403 `SHOP_SUSPENDED` ตั้งแต่ Sprint 2 แต่เว็บแสดงแค่กล่อง error และเทสต์ครอบแค่ `me` ของ Owner ตั๋วนี้ทำส่วนของ AC-05 เรื่อง Suspended Shop ให้ครบ ในเทสต์ให้ตั้ง `suspended_at` ด้วย SQL เพราะปุ่มระงับมาในตั๋ว 08

- [ ] พนักงานและ Customer เห็นเฉพาะหน้า "ร้านถูกระงับ ใช้งานไม่ได้" ตาม[wireframe](../../../docs/wireframes/README.md#ส่วนที่ใช้ร่วมกัน) ไม่มีเมนูของร้าน แต่ออกจากระบบได้
- [ ] ร้านที่ถูกระงับระหว่างเปิดหน้าอยู่: คำขอถัดไปไม่ว่าอ่านหรือเขียนพาไปหน้านั้น
- [ ] ออกจากระบบได้จริงแม้ร้านถูกระงับ (ตอนนี้ทำไม่ได้: `POST /api/auth/logout` ผ่าน `actorFor` ซึ่งตอบ 403 `SHOP_SUSPENDED` ก่อนเพิกถอน session)
- [ ] ล็อกอิน, refresh, รับลิงก์เชิญ, reset และ recovery ของร้านที่ถูกระงับใช้ไม่ได้ และรหัสผ่านไม่ถูกเปลี่ยน
- [ ] เปิดร้านกลับแล้วใช้งานต่อได้ทันทีด้วยข้อมูลเดิม
- [ ] เทสต์ integration ชื่ออ้าง AC-05: ทุกบทบาทรวม Customer ถูกปฏิเสธทุก route ที่ต้องล็อกอิน ยกเว้นการออกจากระบบ โดยอ่าน route จาก Nest แบบเดียวกับ [`customer-role.integration-spec.ts`](../../../apps/api/test/customer-role.integration-spec.ts)
- [ ] E2E: ระงับร้านแล้วทั้งพนักงานและ Customer เห็นหน้าร้านถูกระงับ
- [ ] merge และ deploy

## Comments
