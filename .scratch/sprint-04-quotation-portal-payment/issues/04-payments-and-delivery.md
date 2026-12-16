# 04: Payment, Outstanding Balance และ DELIVERED

**Blocked by:** 03

**Status:** ready-for-human

- [x] Owner และ Receptionist บันทึก Payment ด้วยยอด วิธีชำระ และผู้รับเงิน ไม่มีการรับเงินจริง (AC-29)
- [x] บันทึกได้เมื่องานมี Quotation ที่ได้รับ Approval และยังไม่ DELIVERED ยอดต้องมากกว่า 0 และไม่เกิน Outstanding Balance รองรับการจ่ายบางส่วน
- [x] ล็อก Work Order ก่อนคำนวณยอด เพื่อให้สองการรับเงินพร้อมกันไม่เกินยอดรวม
- [x] ใช้ `Idempotency-Key` บังคับ `operation = 'PAYMENT'` (AC-06)
- [x] Outstanding Balance = ผลรวม `total_satang` ของทุก Quotation ที่ได้รับ Approval ลบผลรวม Payment (AC-30, Q5)
- [x] งาน CANCELLED คิดเฉพาะ Part ที่ Issue สุทธิของรายการในใบที่อนุมัติ ไม่คิดค่าแรงและชิ้นทดแทน ตาม[สูตรในสเป็ก](../spec.md#การตัดสินใจที่เอกสารต้นทางยังไม่ได้กำหนด) ยอดติดลบได้ (Q1)
- [x] `work-orders` ประกาศ port `OutstandingBalance` และ `payments` implement ไม่มี import ย้อนกลับและผ่าน dependency-cruiser
- [x] COMPLETED → DELIVERED ได้เมื่อยอดเป็น 0 และ CANCELLED → DELIVERED ได้เมื่อยอด ≤ 0 เฉพาะ Owner และ Receptionist (AC-31, AC-35)
- [x] DELIVERED เปลี่ยนต่อไม่ได้ (AC-32)
- [x] อ่าน Payment ของงานและ Outstanding Balance พนักงานทุกบทบาทอ่านได้
- [x] เทสต์: จ่ายบางส่วนสองครั้งแล้ว DELIVERED ได้, ยังค้างแล้ว DELIVERED ไม่ได้, จ่ายเกินถูกปฏิเสธ, สองการจ่ายพร้อมกันไม่เกินยอด
- [x] เทสต์: Quotation เพิ่มเติมบวกยอด, งานที่ยกเลิกคิดเฉพาะที่เบิก (รวมกรณี `RETURN_UNUSED` และชิ้นทดแทน) และจ่ายมัดจำเกินแล้วคืนเครื่องได้
- [x] เทสต์: `Idempotency-Key` เดิมไม่เกิด Payment ซ้ำ, สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้
- [x] อัปเดตป้าย Q1 ใน wireframe, ERD และ GLOSSARY (Outstanding Balance ของงานที่ยกเลิก)
- [x] เพิ่มการคืนเงินที่ไม่ได้บันทึกใน[ข้อจำกัด Portfolio](../../../docs/architecture.md#ข้อจำกัดที่ต้องระบุใน-portfolio)
- [x] เพิ่ม route ใน smoke test, merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (17 ธ.ค. 2569): [`payments.integration-spec.ts`](../../../apps/api/test/payments.integration-spec.ts), integration, unit, API e2e, lint, depcruise และ smoke ของ route กับ stack ในเครื่อง ยังไม่ได้ merge หรือ deploy ไม่มี migration ใหม่ เจ้าของโปรเจกต์ต้องอ่านโค้ดเพราะเป็นเรื่องเงิน

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- route คือ `GET` และ `POST .../work-orders/{id}/payments` (201) ทั้งสองคืน `approvedTotalSatang`, `chargedSatang` (ยอดที่คิดจริง), `outstandingBalanceSatang`, รายการ Payment และ `canRecordPayment` ผู้รับเงินคือ User ที่บันทึก
- Payment ที่รับไม่ได้ตอบ 409: `NOT_APPROVED`, `OVER_BALANCE` หรือ `ALREADY_DELIVERED` ส่วนการเปลี่ยนเป็น DELIVERED ที่ยังค้างตอบ `BALANCE_OUTSTANDING`
- `allowed.statuses` ของ Work Order ไม่มี DELIVERED ขณะที่ยังมียอดค้าง
- `payments` เรียก `work-orders`, `inventory` และ `users` ตรง ๆ แก้ตารางโมดูลใน architecture.md แล้ว ยอดที่อนุมัติอ่านผ่าน `ApprovedQuotationsService` เพราะ `QuotationsService` พึ่ง `WorkOrdersService` ซึ่งพึ่ง port นี้อีกที

จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ:

- ฉบับแรกเลือกสูตรของงานยกเลิกจากสถานะ `CANCELLED` พอเปลี่ยนเป็น DELIVERED ยอดกลับเป็นยอดเต็มของใบ (ยอดที่ร้านต้องคืนกลายเป็นยอดค้าง) รีวิวเจอ จึงเปลี่ยนไปดู `cancellation_reason` และเพิ่มเทสต์

เจ้าของโปรเจกต์ตัดสินแล้ว (17 ธ.ค. 2569):

- งานที่ยกเลิกยังคิดเงิน Part ที่แจ้ง DOA หรือเสียแล้วไม่ได้ Issue ชิ้นทดแทน (ไม่ขอชิ้นทดแทน หรือยังรอคิว) ตรงตามสูตรในสเป็กที่หักเฉพาะ `RETURN_UNUSED` แต่ขัดกับ AC-25 "DOA ไม่คิดเงิน Customer" ให้คงตามสเป็ก บันทึกข้อยกเว้นไว้ที่ AC-25 และมีเทสต์ล็อกพฤติกรรมนี้

สำหรับ [ตั๋ว 08](08-web-payment-and-contact.md): หน้าเว็บยังไม่มีฟอร์ม Payment เมื่อ deploy ตั๋วนี้แล้ว งานที่มี Approval และยังไม่ได้จ่ายจะไม่มีปุ่ม DELIVERED บนหน้าเว็บ จนกว่าตั๋ว 08 จะ deploy (บันทึก Payment ได้ผ่าน API เท่านั้น)
