# 09: คืนของ อะไหล่เสียในงาน และชิ้นทดแทน

**Blocked by:** 07

**Status:** ready-for-human

- [ ] `RETURN_UNUSED` และ `MARK_DEFECTIVE` จากงาน เฉพาะ Owner และ Technician ที่รับมอบหมาย เมื่องานเป็น `IN_PROGRESS`, `WAITING_FOR_PARTS` หรือ `CANCELLED` (AC-23)
- [ ] ทั้งสองอย่างเพิ่ม `returned_quantity` ด้วย conditional update จึงคืนหรือแจ้งเสียเกินที่เบิกไม่ได้
- [ ] `MARK_DEFECTIVE` จากงานเข้า Quarantine ต้องระบุ `REPAIR_DAMAGE` หรือ `DOA` และหมายเหตุ บันทึกต้นทุนของ `ISSUE` ล่าสุดของ Reservation นั้น (AC-24, AC-25)
- [ ] ถ้าต้องการชิ้นทดแทน จองใน transaction เดียวกันโดยชี้ `replaces_movement_id` ของไม่พอเข้าคิว (AC-24) ใช้ได้เมื่องานยังไม่ `CANCELLED`
- [ ] ของที่คืนเข้า Available จัดสรรให้คิวตาม[ตั๋ว 05](05-reservation-and-queue.md)
- [ ] เทสต์: สองคำขอคืนพร้อมกันจากชิ้นเดียว สำเร็จคำขอเดียว
- [ ] เทสต์: สิทธิ์แบบ matrix, อีกร้านเข้าถึงไม่ได้ และยอดตรงกับ Stock Movement
