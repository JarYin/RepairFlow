# 04: Payment, Outstanding Balance และ DELIVERED

**Blocked by:** 03

**Status:** ready-for-human

- [ ] Owner และ Receptionist บันทึก Payment ด้วยยอด วิธีชำระ และผู้รับเงิน ไม่มีการรับเงินจริง (AC-29)
- [ ] บันทึกได้เมื่องานมี Quotation ที่ได้รับ Approval และยังไม่ DELIVERED ยอดต้องมากกว่า 0 และไม่เกิน Outstanding Balance รองรับการจ่ายบางส่วน
- [ ] ล็อก Work Order ก่อนคำนวณยอด เพื่อให้สองการรับเงินพร้อมกันไม่เกินยอดรวม
- [ ] ใช้ `Idempotency-Key` บังคับ `operation = 'PAYMENT'` (AC-06)
- [ ] Outstanding Balance = ผลรวม `total_satang` ของทุก Quotation ที่ได้รับ Approval ลบผลรวม Payment (AC-30, Q5)
- [ ] งาน CANCELLED คิดเฉพาะ Part ที่ Issue สุทธิของรายการในใบที่อนุมัติ ไม่คิดค่าแรงและชิ้นทดแทน ตาม[สูตรในสเป็ก](../spec.md#การตัดสินใจที่เอกสารต้นทางยังไม่ได้กำหนด) ยอดติดลบได้ (Q1)
- [ ] `work-orders` ประกาศ port `OutstandingBalance` และ `payments` implement ไม่มี import ย้อนกลับและผ่าน dependency-cruiser
- [ ] COMPLETED → DELIVERED ได้เมื่อยอดเป็น 0 และ CANCELLED → DELIVERED ได้เมื่อยอด ≤ 0 เฉพาะ Owner และ Receptionist (AC-31, AC-35)
- [ ] DELIVERED เปลี่ยนต่อไม่ได้ (AC-32)
- [ ] อ่าน Payment ของงานและ Outstanding Balance พนักงานทุกบทบาทอ่านได้
- [ ] เทสต์: จ่ายบางส่วนสองครั้งแล้ว DELIVERED ได้, ยังค้างแล้ว DELIVERED ไม่ได้, จ่ายเกินถูกปฏิเสธ, สองการจ่ายพร้อมกันไม่เกินยอด
- [ ] เทสต์: Quotation เพิ่มเติมบวกยอด, งานที่ยกเลิกคิดเฉพาะที่เบิก (รวมกรณี `RETURN_UNUSED` และชิ้นทดแทน) และจ่ายมัดจำเกินแล้วคืนเครื่องได้
- [ ] เทสต์: `Idempotency-Key` เดิมไม่เกิด Payment ซ้ำ, สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้
- [ ] อัปเดตป้าย Q1 ใน wireframe, ERD และ GLOSSARY (Outstanding Balance ของงานที่ยกเลิก)
- [ ] เพิ่มการคืนเงินที่ไม่ได้บันทึกใน[ข้อจำกัด Portfolio](../../../docs/architecture.md#ข้อจำกัดที่ต้องระบุใน-portfolio)
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments
