# 11: Expired Shop เป็นแบบอ่านอย่างเดียว

**Blocked by:** 10

**Status:** ready-for-human

ส่วนที่เหลือของ AC-05 ตาม[ตารางสถานะร้าน](../../../docs/architecture.md#การเงิน)และ[การตัดสินใจใน spec](../spec.md#subscription)

- [ ] migration เติมแถว `TRIAL` ให้ร้านที่ยังไม่มี (ร้านที่สมัครด้วยโค้ดเก่าระหว่าง deploy ของตั๋ว 10)
- [ ] ตรวจใน `ShopTransactionInterceptor` หลังอ่าน session และก่อน handler: ร้านหมดอายุและ method แก้ข้อมูล ตอบ 403 `SHOP_EXPIRED` เว้นแต่ route ที่ติด `@AllowedWhenExpired()`
- [ ] ติด `@AllowedWhenExpired()` เฉพาะ: Customer อนุมัติและปฏิเสธ Quotation, อ่าน Notification แล้ว, ออกจากระบบ และเปลี่ยน recovery codes
- [ ] พนักงานบันทึกคำตอบแทน Customer ไม่ได้
- [ ] Customer อนุมัติในร้านที่หมดอายุแล้ว การจองอะไหล่ เปลี่ยนสถานะงาน และ Notification ยังเกิดครบใน transaction เดียว
- [ ] Suspended Shop มาก่อน Expired Shop เมื่อเป็นทั้งคู่
- [ ] `GET /api/auth/me` บอกว่าร้านหมดอายุหรือไม่ เพื่อให้เว็บซ่อนปุ่มได้
- [ ] แก้ข้อความ "global guard" ใน[หัวข้อการเงิน](../../../docs/architecture.md#การเงิน)ให้ตรงกับจุดที่ตรวจจริง
- [ ] เทสต์ชื่ออ้าง AC-05: อ่านทุก route จาก Nest แล้วทุก route ที่แก้ข้อมูลถูกปฏิเสธด้วย `SHOP_EXPIRED` ยกเว้นรายการที่เขียนไว้ในเทสต์ตรง ๆ route ใหม่ที่ติดข้อยกเว้นจึงทำให้เทสต์ล้มจนกว่าจะมีคนเพิ่มเอง
- [ ] เทสต์: route ที่อ่านข้อมูลใช้ได้ทุกบทบาท, หมดอายุกลาง session มีผลในคำขอถัดไป และขอบเขตเวลาก่อนกับหลังวินาทีที่หมดอายุ
- [ ] merge และ deploy

## Comments
