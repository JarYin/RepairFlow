# 12: MockPaymentProvider และ webhook

**Blocked by:** 11

**Status:** ready-for-human

วงจร Trial → active → expired ผ่าน event ที่ลงลายเซ็นจริง ([ADR-0007](../../../docs/adr/0007-simulated-subscription-payments.md))

- [ ] `billing` ประกาศ `PaymentProvider` และมี `MockPaymentProvider` เป็นตัวเดียว
- [ ] Owner สั่งชำระแบบสาธิต และสั่งจำลองให้หมดอายุได้ ทั้งสองทางส่ง event ผ่าน webhook ไม่แก้ `subscriptions` ตรง route ชำระติด `@AllowedWhenExpired()` บทบาทอื่นได้ 403
- [ ] webhook รับจากผู้เรียกที่ไม่ใช่ browser ตรวจ HMAC จาก body ดิบก่อนแปลง JSON เทียบแบบเวลาคงที่ และปฏิเสธ event ที่เวลาห่างเกิน 5 นาที
- [ ] secret อยู่ใน `BILLING_WEBHOOK_SECRET` แยกจาก `JWT_SECRET` เพิ่มใน `.env.example` และ README ถ้าไม่ตั้ง route ของ billing ตอบ 503 และส่วนอื่นทำงานปกติ
- [ ] event ชำระสำเร็จ: สถานะเป็น `ACTIVE` และ `period_ends_at` เพิ่ม 30 วันจากค่าที่มากกว่าระหว่างวันหมดอายุเดิมกับเวลาที่รับ
- [ ] event หมดอายุ: ปรับ `period_ends_at` เป็นเวลาที่รับ ไม่เพิ่มสถานะใหม่
- [ ] event ซ้ำตอบ 200 โดยไม่ต่ออายุอีก รวมกรณีส่งพร้อมกัน
- [ ] event, การเปลี่ยน Subscription และ Audit Log อยู่ใน transaction เดียวกัน
- [ ] คำขอชำระไม่ถือล็อกแถว `subscriptions` ระหว่างเรียก webhook เพราะ webhook ใช้อีก transaction และจะรอกันเอง
- [ ] เทสต์: ลายเซ็นผิด, body ถูกแก้, เวลาเก่า, event ซ้ำทีละคำขอและพร้อมกัน, จ่ายก่อนและหลังหมดอายุ และ event ของร้านหนึ่งไม่กระทบอีกร้าน
- [ ] เทสต์: ร้านที่หมดอายุชำระแล้วเขียนข้อมูลได้ในคำขอถัดไป
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

**เจ้าของโปรเจกต์ทำเอง:**

- [ ] ตั้ง `BILLING_WEBHOOK_SECRET` บน Vercel ก่อนตรวจบน production

## Comments
