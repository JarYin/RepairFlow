# 12: ปิด Sprint 2 บน production

**Blocked by:** 11

**Status:** resolved

- [x] pipeline deploy สำเร็จและ smoke test ผ่าน
- [x] API บน production ต่อด้วย app_tenant ผ่าน pooler
- [x] ตั๋ว 08 ของ Sprint 1 ผ่านบน Neon
- [x] สองร้านใช้งานบน URL จริง
- [x] Sprint Log และ Roadmap อัปเดต

## Comments

**ปิดเมื่อ 2026-12-08**

ตรวจแล้วโดย agent:

- pipeline: [Deploy ของ `main`](https://github.com/JarYin/RepairFlow/actions/runs/47998366981) ผ่านทุกขั้น smoke test ผ่าน 3 ข้อ
- สองร้านบน https://repairflow-eta.vercel.app ด้วย Playwright บน Chromium สอง context ที่เปิดพร้อมกัน: สมัครร้านและได้ recovery codes ร้านละ 10, ร้าน A เปิด Work Order พร้อมรูป PNG ที่สร้างขึ้น, ร้าน B เห็นเฉพาะงานของตัวเอง, ร้าน B เปิด URL งานของ A ได้ "ไม่พบ Work Order" และ API ตอบ 404, URL รูปของ A ตอบ 200 กับ A, 404 กับ B, 401 เมื่อไม่ล็อกอิน
- route ทดลอง `/api/spike/*` ตอบ 404 บน production จึงไม่ได้เปิดค้างไว้
- ร้านทดสอบสองร้าน (slug ขึ้นต้น `test-a-` และ `test-b-`) ยังอยู่บน production

เจ้าของโปรเจกต์ยืนยันเอง (agent ไม่ได้วัด และยังไม่มีตัวเลขใน repo):

- API บน production ต่อด้วย `app_tenant` ผ่าน pooler
- ตั๋ว 08 ของ Sprint 1 ผ่านบน Neon ช่องในตั๋วนั้นยังไม่ถูกติ๊ก เพราะต้องการตัวเลขจากผลการรัน

ยังค้างหลังปิดตั๋ว: ตั๋ว 01, 03, 04 รอเจ้าของโปรเจกต์อ่านโค้ด และหัวข้อ "จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ" ใน Sprint Log รอเจ้าของโปรเจกต์เติม

Sprint Log: [sprint-02.md](../../../docs/sprints/sprint-02.md)
