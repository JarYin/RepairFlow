# 08: ยกเลิก, COMPLETED และการซ่อมต่อ

**Blocked by:** 05

**Status:** ready-for-human

- [ ] เปลี่ยนเป็น `CANCELLED` หรือ `COMPLETED` แล้ว `RELEASE` ยอดที่ยังไม่เบิกทุกรายการ และเปลี่ยน Part Request ที่ `QUEUED` เป็น `CANCELLED` ใน transaction เดียวกับ Status History (AC-34)
- [ ] ยกเลิกคำขอของงานตัวเองก่อนจัดสรรของที่คืนมาให้คิว จึงไม่จัดสรรกลับให้งานเดิม
- [ ] ของที่เบิกไปแล้วไม่ถูกคืนอัตโนมัติ
- [ ] `WAITING_FOR_PARTS → IN_PROGRESS` ถูกปฏิเสธด้วย 409 ถ้างานยังมี Part Request ที่ `QUEUED` และ `allowed.statuses` ไม่เสนอสถานะนั้น (AC-20)
- [ ] หน้า Work Order บอกว่าซ่อมต่อไม่ได้เพราะรออะไหล่
- [ ] เทสต์: ยกเลิกพร้อมกับ `RECEIPT` ของ Part เดียวกัน ไม่เหลือ Reservation ของงานที่ยกเลิก
- [ ] เทสต์: ยกเลิกพร้อมกับ Issue ได้ผลใดผลหนึ่งครบถ้วน และยอดตรง
- [ ] เทสต์: error กลาง transaction แล้วสถานะงานและยอดไม่เปลี่ยน
