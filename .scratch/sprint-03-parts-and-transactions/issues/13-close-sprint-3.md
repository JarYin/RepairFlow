# 13: ปิด Sprint 3 บน production

**Blocked by:** 06, 12

**Status:** resolved

- [x] pipeline deploy สำเร็จและ smoke test ผ่าน
- [x] บน URL จริง: เพิ่ม Part, รับเข้า, ทำ movement ของคลัง และประวัติตรงกับยอด
- [x] บน URL จริง: อีกร้านไม่เห็น Part และ Stock Movement
- [x] เจ้าของโปรเจกต์อ่านโค้ดของตั๋ว `ready-for-human` ทุกบรรทัดตาม[กติกาการใช้ AI](../../../docs/roadmap.md#การใช้-ai)
- [x] Sprint Log (รวมจุดที่แก้สิ่งที่ AI เสนอ ซึ่งจดระหว่างทาง) และ Roadmap อัปเดต
- [x] งานที่ยกไป Sprint 4 บันทึกพร้อมเหตุผล

## Comments

ตรวจเมื่อ 15 ธ.ค. 2569: [Deploy](https://github.com/JarYin/RepairFlow/actions/runs/49579581006) ผ่านหลัง merge [PR #8](https://github.com/JarYin/RepairFlow/pull/8) และ route ของ Sprint 3 บน production ตอบ 401 (ก่อนหน้านั้นตอบ 404) เจ้าของโปรเจกต์ยืนยันว่าตรวจเพิ่ม Part, รับเข้า, ประวัติตรงยอด และอีกร้านมองไม่เห็นบน URL จริงแล้วผ่าน

เจ้าของโปรเจกต์อ่านเทสต์ของ[ตั๋ว 12](12-failure-table.md) แล้วผ่าน จึงปิดตั๋ว 12 และตั๋วนี้ Sprint Log อยู่ที่ [sprint-03.md](../../../docs/sprints/sprint-03.md)
