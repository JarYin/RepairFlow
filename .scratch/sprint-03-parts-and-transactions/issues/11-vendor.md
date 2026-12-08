# 11: `VENDOR_SEND` และ `VENDOR_RESOLVE`

**Blocked by:** 10

**Status:** ready-for-human

ตัดเป็นอันดับแรกถ้าไม่ทัน ตาม[สเป็ก](../spec.md#เวลาและการตัดงาน)

- [ ] `VENDOR_SEND` จาก Defective ไป At Vendor โดยระบุ `RETURN` หรือ `REPAIR`
- [ ] `VENDOR_RESOLVE` จาก At Vendor: `REPLACED` และ `REPAIRED` เข้า Available, `CREDIT` ออกภายนอก
- [ ] ชื่อผู้ขายหรือเลขอ้างอิงเก็บใน `reason` เพราะไม่มีตารางผู้ขาย
- [ ] ของที่เข้า Available จัดสรรให้คิว
- [ ] เพิ่มในเมนู Actions บนหน้า `/parts`
- [ ] เทสต์ของทุกทาง, สิทธิ์ Owner เท่านั้น และอีกร้านเข้าถึงไม่ได้
