# 04: จัดการพนักงาน ลิงก์เชิญ และการกู้บัญชี

**Blocked by:** 03

**Status:** resolved

- [x] Owner เชิญ Receptionist และ Technician, เปลี่ยนบทบาท และปิดบัญชีได้ โดยมีผลทันที
- [x] ลิงก์ใช้ครั้งเดียว มีวันหมดอายุ เก็บเฉพาะ hash
- [x] Owner กู้บัญชีด้วย recovery code ที่ใช้ได้ครั้งเดียว
- [x] มี CLI กู้บัญชี Owner ที่เขียน Audit Log

## Comments

ตรวจกับ Postgres ในเครื่อง (unit, integration, Playwright) เมื่อ 2026-12-07 ยังไม่ผ่าน CI และยังไม่อยู่บน production **รอเจ้าของโปรเจกต์อ่านทุกบรรทัดตาม Roadmap**

**ปิดเมื่อ 2026-12-08:** เจ้าของโปรเจกต์ยืนยันว่าอ่านโค้ดแล้ว หลังจากนั้นโค้ดผ่าน CI และขึ้น production แล้ว ([ตั๋ว 12](12-close-sprint-2.md))
