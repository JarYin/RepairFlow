# 06: หน้าคิว Part Request และการจัดลำดับ

**Blocked by:** 05

**Status:** resolved

- [x] อ่านคิวที่ `QUEUED` แยกตาม Part พร้อมเลข Work Order และจำนวนที่ยังขาด เฉพาะ Owner
- [x] Owner เลื่อนคำขอขึ้นหรือลงภายในคิวของ Part เดียวกัน มี Audit Log และไม่ชนกับการจัดสรรที่เกิดพร้อมกัน
- [x] แท็บ Part Request queue ตาม [wireframe](../../../docs/wireframes/inventory.md)
- [x] เทสต์: หลังเลื่อนลำดับ `RECEIPT` จัดสรรตามลำดับใหม่
- [x] เทสต์: สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้

## Comments

โค้ดเสร็จครบทุกข้อและเทสต์ผ่านในเครื่อง ([`part-queue.integration-spec.ts`](../../../apps/api/test/part-queue.integration-spec.ts)) ลองหน้าจอจริงด้วยเบราว์เซอร์บนฐานข้อมูลทดสอบแล้ว (ใส่ Part Request ด้วย SQL เพราะยังไม่มี route จอง) ยังไม่ได้ merge ขึ้น production และ deploy ตาม Definition of Done และยังไม่ได้เพิ่ม Playwright E2E ไม่มี migration ใหม่

เปลี่ยน `**Status:**` เป็น `ready-for-human` เพราะที่เหลือคือ merge, deploy และตรวจบน production ซึ่งต้องให้เจ้าของโปรเจกต์ทำ ตารางตั๋วใน spec ยังเขียน `ready-for-agent`

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- `GET /api/part-requests` และ `POST /api/part-requests/:id/move` (`{ "direction": "UP" | "DOWN" }`, ตอบ 204) อยู่ในโมดูล `work-orders` เพราะคิวต้องแสดงเลข Work Order และ `inventory` เรียก `work-orders` ไม่ได้ ส่วนกฎและสิทธิ์อยู่ใน `PartQueueService` ของ `inventory`
- เลื่อนทีละขั้นโดยสลับ `queue_position` กับรายการที่ติดกัน หลังล็อก `stock_levels` ของ Part นั้น
- เลื่อนเกินหัวหรือท้ายคิวตอบ 204 โดยไม่เปลี่ยนอะไรและไม่เขียน Audit Log เพราะอาจเกิดจากของเพิ่งเข้าแล้วหัวคิวออกไป
- เลื่อนคำขอที่ไม่ได้ `QUEUED` แล้วตอบ 409 `PART_REQUEST_NOT_QUEUED`
- Audit Log เป็น `part_request.moved` เก็บทิศทาง, ตำแหน่งเดิมกับใหม่ และคำขอที่สลับด้วย รายการที่ถูกสลับไม่มีแถวของตัวเอง
- คิวเรียงตามชื่อ Part แล้วตามลำดับคิว คอลัมน์ "ลำดับ" นับใหม่ในแต่ละ Part และยังไม่แบ่งหน้า
- ย้าย `holdOpen` และ `untilStockIsAwaited` ของเทสต์จากตั๋ว 05 ไปที่ `test/support.ts`

**เจ้าของโปรเจกต์ตรวจโค้ดแล้ว ผ่าน** (ยืนยันในแชตเมื่อ 15 ธ.ค. 2569)
