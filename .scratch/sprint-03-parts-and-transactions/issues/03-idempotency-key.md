# 03: `Idempotency-Key`

**Blocked by:** 02

**Status:** ready-for-human

ใช้กับ `RECEIPT` ในตั๋วนี้ แล้ว [ตั๋ว 07](07-issue.md) ใช้กับ Issue ส่วน Approval และ Payment จะใช้ใน Sprint 4 จึงต้องไม่ผูกกับคลัง

- [x] ตาราง `idempotency_keys` อยู่ในโมดูล `database` ตาม [ERD](../../../docs/erd.md#notification-audit-log-และ-idempotency) เพิ่มคอลัมน์ hash ของคำขอ พร้อม RLS และ `UNIQUE (shop_id, operation, key)`
- [x] เก็บ key และผลลัพธ์ใน transaction เดียวกับงาน งานที่ล้มเหลวจึงส่งซ้ำด้วย key เดิมได้
- [x] ส่งซ้ำหลัง commit ได้สถานะและเนื้อหาเดิมโดยไม่ทำงานซ้ำ
- [x] สองคำขอ key เดียวกันพร้อมกัน ทำงานครั้งเดียว และคำขอที่สองได้ผลของคำขอแรก
- [x] key เดิมแต่เนื้อหาหรือปลายทางต่าง ตอบ 422
- [x] ไม่ส่ง header ตอบ 400
- [x] ตรวจสิทธิ์ก่อนคืนผลที่เก็บไว้
- [x] หน้าเว็บสร้าง key ต่อการกรอกฟอร์มหนึ่งครั้ง และใช้ key เดิมเมื่อกดส่งซ้ำ
- [x] อัปเดตแถว `idempotency_keys` ใน[ตารางโมดูลของ ERD](../../../docs/erd.md#โมดูลและตาราง)
- [x] เทสต์: key เดียวกันของสองร้านไม่ชนกัน

## Comments

โค้ดเสร็จครบทุกข้อและเทสต์ผ่านในเครื่อง ยังไม่ได้ merge ขึ้น production และ deploy ตาม Definition of Done

วิธีใช้ซ้ำ (ตั๋ว [07](07-issue.md), Approval และ Payment):

- controller รับ key ด้วย `@IdempotencyKey()` จาก `src/idempotency-key.ts`
- service เรียก `IdempotencyService.run({ operation, key, actorUserId, input, responseStatus }, work)` จาก `DatabaseModule` โดย `input` คือ id ใน path รวมกับ body
- ตรวจสิทธิ์**ก่อน**เรียก `run` เพราะการคืนผลเดิมไม่เรียก `work` และห้ามล็อกแถวใดก่อนหน้า ตาม[ลำดับการล็อก](../spec.md#ลำดับการล็อก)
- ของที่เปลี่ยนได้หลังทำงานสำเร็จ เช่น สถานะงาน ให้ล็อกและตรวจ**ใน** `work` ไม่อย่างนั้นการส่งซ้ำจะถูกปฏิเสธแทนที่จะได้ผลเดิม
- ห้าม catch error จาก `work` ไว้ใน transaction เดียวกัน
- retry เมื่อ `40P01` ต้องรันทั้ง transaction ใหม่ แถว key จะ rollback ไปด้วย (มีเทสต์แล้ว)

สิ่งที่ตัดสินเพิ่มระหว่างทำ:

- hash ของคำขอรวม id ของผู้ส่ง User คนอื่นที่ใช้ key เดียวกันจึงได้ 422 เพราะผลที่เก็บไว้อาจมีข้อมูลที่เห็นได้เฉพาะคนแรก เช่น ต้นทุน
- "ปลายทางต่าง" หมายถึง id ใน path เช่น คนละ Part ส่วน key เดียวกันคนละ `operation` นับแยกกันตาม `UNIQUE (shop_id, operation, key)`
- key เป็นข้อความ 1–200 ตัวอักษร ไม่บังคับรูปแบบ ไม่ส่งหรือยาวเกินตอบ 400 `IDEMPOTENCY_KEY_REQUIRED` ส่วนข้อมูลไม่ตรงตอบ 422 `IDEMPOTENCY_KEY_REUSED`
- ผลที่คืนตอนส่งซ้ำคือภาพ ณ ตอนทำครั้งแรก แม้ยอดจะเปลี่ยนไปแล้ว สถานะ HTTP มาจาก route เดิม และเก็บใน `response_status` ด้วย
- หน้าเว็บ: ถ้าคำตอบหายแล้วผู้ใช้**แก้ค่า**ก่อนกดส่งใหม่ จะได้ข้อความว่าบันทึกไปแล้วด้วยข้อมูลอื่น ต้องปิดฟอร์มแล้วตรวจรายการก่อน
- `app_tenant` ยังลบแถวไม่ได้ Cron ใน Sprint 6 ต้องเพิ่มสิทธิ์
- helper `Browser` ของเทสต์ส่ง `Idempotency-Key` ใหม่ทุก POST (ส่ง `undefined` เพื่อไม่ให้มี header)
- เพิ่มขั้น "คำตอบหายแล้วกดซ้ำ" ใน `apps/web/e2e/shops.spec.ts` ยังไม่ได้รันชุด Playwright ตรวจขั้นตอนเดียวกันด้วยสคริปต์ชั่วคราวบน port และฐานข้อมูลแยกแล้วผ่าน
