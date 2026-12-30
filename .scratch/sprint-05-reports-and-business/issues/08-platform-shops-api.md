# 08: API รายชื่อร้าน ตัวเลขรวม ระงับ และ Audit Log

**Blocked by:** 07

**Status:** ready-for-human

- [ ] `GET /api/platform/shops`: ชื่อ, slug, วันที่สมัคร, สถานะการระงับ, จำนวน User และจำนวน Work Order ค้นตามชื่อหรือ slug กรองเฉพาะร้านที่ถูกระงับ แบ่งหน้า
- [ ] ระงับและเปิดร้าน: ต้องระบุเหตุผล เปลี่ยน `shops.suspended_at` และเขียน `platform_audit_logs` ใน transaction เดียวกัน
- [ ] ระงับร้านที่ถูกระงับแล้ว หรือเปิดร้านที่เปิดอยู่ ได้ 409 และไม่เกิด Audit Log สองคำขอพร้อมกันสำเร็จคำขอเดียว
- [ ] ระงับแล้วคำขอถัดไปของ session ที่เปิดอยู่ในร้านนั้นได้ `SHOP_SUSPENDED` ทันที และร้านอื่นไม่กระทบ
- [ ] บัญชี `is_read_only` อ่านได้ทุกหน้าแต่ระงับหรือเปิดร้านไม่ได้ (403)
- [ ] `GET /api/platform/audit-logs`: ผู้ทำ, การกระทำ, ร้าน, เหตุผล และเวลา กรองตามร้านได้ แบ่งหน้า ร้านที่ถูกลบไปแล้วยังแสดงแถว
- [ ] เทสต์: response ของทุก route ใต้ `/api/platform` ไม่มีข้อมูล Customer, Device หรือ Work Order รายแถว โดยตรวจกับ schema ของ contract แบบไม่รับฟิลด์เกิน
- [ ] เทสต์: error กลางทางของการระงับไม่เหลือทั้งสถานะและ Audit Log
- [ ] เทสต์: ไม่มี session, token ของร้านทุกบทบาท และบัญชีอ่านอย่างเดียว
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

สถานะ Subscription ไม่อยู่ในตั๋วนี้ มาในตั๋ว 14 เพื่อให้ Platform Admin เสร็จได้แม้ตัด billing

## Comments
