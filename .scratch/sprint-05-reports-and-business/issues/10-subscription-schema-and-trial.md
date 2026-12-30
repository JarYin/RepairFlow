# 10: Schema ของ Subscription และ Trial ตอนสมัคร

**Blocked by:** [ตั๋ว 13 ของ Sprint 4](../../sprint-04-quotation-portal-payment/issues/13-close-sprint-4.md) (AC-36 ผ่านบน URL จริงแล้ว 29 ธ.ค. 2569) และคำตอบด้านล่าง

**Status:** needs-info

**เจ้าของโปรเจกต์ต้องตอบก่อนเริ่ม** ([ที่มาและข้อเสนอ](../spec.md#รอเจ้าของโปรเจกต์ตัดสิน)) ได้คำตอบแล้วเปลี่ยนสถานะเป็น `ready-for-human`

- [x] ตัด billing หรือไม่: ยังไม่ตัด (28 ธ.ค. 2569) แต่ถ้า Sprint 4 ยังไม่ผ่าน AC-36 บน URL จริงภายใน 3 ม.ค. 2570 ให้ปิดตั๋ว 10–14 เป็น `wontfix` ทันที (AC-36 ผ่าน 29 ธ.ค. 2569 จึงไม่ตัด)
- [ ] Trial 14 วัน และรอบ Subscription 30 วันที่ราคา 299 บาท ใช้ค่านี้หรือไม่
- [ ] ร้านเดิมบน production ได้ Trial นับจากวันที่ migrate ใช่หรือไม่

ตั๋วนี้เก็บข้อมูลอย่างเดียว ยังไม่บังคับการหมดอายุ (ตั๋ว 11) เพื่อให้ร้านที่สมัครด้วยโค้ดเก่าระหว่าง migrate กับ deploy ไม่ถูกปิดกั้น

- [ ] migration สร้าง `subscriptions` และ `subscription_events` ตาม [ERD](../../../docs/erd.md#ตาราง-platform-และตารางร่วม): หนึ่งแถวต่อร้าน, `provider_event_id` ไม่ซ้ำ, composite foreign key, `ENABLE` และ `FORCE` RLS
- [ ] สถานะเก็บแค่ `TRIAL` กับ `ACTIVE` ส่วน Expired Shop คำนวณจาก `period_ends_at <= now()`
- [ ] `app_tenant` แก้หรือลบ `subscription_events` ไม่ได้ และลบ `subscriptions` ไม่ได้
- [ ] ร้านเดิมทุกร้านได้แถว `TRIAL` ใน migration
- [ ] โมดูล `billing` เรียกได้แค่ `shops` และ `audit-logs` และการสมัครร้านเริ่ม Trial ใน transaction เดียวกัน ถ้าล้มเหลวไม่เหลือร้าน
- [ ] เพิ่ม `billing` ในช่อง "เรียกใช้ได้" ของ `auth` ใน[ตารางโมดูล](../../../docs/architecture.md#โมดูล) และ dependency-cruiser ผ่าน
- [ ] `GET /api/subscription`: สถานะ, วันสิ้นสุด และหมดอายุหรือยัง พนักงานทุกบทบาทอ่านได้ Customer ไม่ได้
- [ ] เทสต์: สมัครแล้วได้ Trial, RLS, อีกร้านเข้าถึงไม่ได้ และ migration กับข้อมูลแบบ production
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments
