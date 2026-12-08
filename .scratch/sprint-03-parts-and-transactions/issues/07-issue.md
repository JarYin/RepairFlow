# 07: Issue และการจัดการ deadlock

**Blocked by:** 03, 05

**Status:** ready-for-human

- [ ] อ่าน Reservation และ Part Request ของ Work Order ได้ พนักงานทุกบทบาทอ่านได้
- [ ] Issue หลายรายการด้วยคำขอเดียว เฉพาะ Owner และ Technician ที่รับมอบหมาย เมื่องานเป็น `IN_PROGRESS`
- [ ] ตัดจาก Reservation ของ Work Order นั้นเท่านั้นด้วย conditional update และเขียน `ISSUE` พร้อมต้นทุนต่อหน่วย (AC-21, AC-22)
- [ ] รายการใดไม่พอ ล้มเหลวทั้งคำขอ
- [ ] ใช้ `Idempotency-Key`
- [ ] ล็อกตาม[ลำดับในสเป็ก](../spec.md#ลำดับการล็อก)
- [ ] เมื่อเจอ `40P01` รันทั้ง transaction ใหม่ ไม่เกิน 3 ครั้ง เฉพาะ route ที่เปิดไว้ route อัปโหลดรูปต้องไม่ถูกรันซ้ำ
- [ ] เทสต์ยืนยันว่า handler ถูกเรียกใหม่จริงตอน retry ผ่าน `ShopTransactionInterceptor` ไม่ใช่แค่ใน service
- [ ] เทสต์: สองคำขอพร้อมกันจาก Reservation เดียวกัน 1 ชิ้น สำเร็จคำขอเดียว
- [ ] เทสต์: สร้าง deadlock จริงกับ Postgres แล้วคำขอสำเร็จหลัง retry และยอดตรง
- [ ] เทสต์: สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้
