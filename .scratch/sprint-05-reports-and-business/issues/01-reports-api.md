# 01: โมดูล reports และตัวเลขของ Dashboard

**Blocked by:** [Sprint 4 PR #13](https://github.com/JarYin/RepairFlow/pull/13)

**Status:** ready-for-agent

Owner เรียก API เดียวแล้วได้ตัวเลขทุกตัวของ [Dashboard](../../../docs/wireframes/dashboard.md) ตาม[นิยามในรายงาน](../../../docs/architecture.md#รายงาน)และ[การตัดสินใจใน spec](../spec.md#รายงานและ-audit-log)

- [ ] โมดูล `reports` อ่านอย่างเดียว อ่านตารางของโมดูลอื่นได้โดยตรง ไม่มีโมดูลใดเรียก `reports` และผ่าน dependency-cruiser
- [ ] `GET /api/reports/dashboard` เฉพาะ Owner บทบาทอื่นได้ 403 พร้อม contract ใน `packages/contracts`
- [ ] รับช่วงเป็นเดือนนี้ (ค่าเริ่มต้น), เดือนก่อน หรือ `from` กับ `to` คืนวันที่ที่ใช้จริงและ timezone ของ Shop ช่วงที่ `from` หลัง `to` ได้ 400
- [ ] งานตามสถานะครบ 8 สถานะ รวมสถานะที่เป็น 0
- [ ] งานเกินกำหนดใช้เงื่อนไขเดียวกับตัวกรอง `overdue` ของรายการ Work Order
- [ ] งานที่ยังไม่ DELIVERED ต่อ Technician รวมแถวของงานที่ยังไม่มอบหมาย และ Technician ที่ถูกปิดบัญชีแต่ยังมีงานค้าง
- [ ] ระยะเวลาซ่อมเฉลี่ยจาก `status_history` ตั้งแต่ RECEIVED ถึง COMPLETED ของงานที่ COMPLETED ในช่วง คืน null เมื่อไม่มีงาน
- [ ] รายได้จาก `payments.received_at` และต้นทุนความเสียหายจาก `stock_movements` ในช่วง เป็นจำนวนเต็มหน่วยสตางค์
- [ ] migration เพิ่ม index `payments (shop_id, received_at)` เพราะตอนนี้มีแค่ index ตาม Work Order
- [ ] เทสต์: seed ข้อมูลที่รู้คำตอบ แล้วเทียบทุกตัวเลขกับค่าที่เขียนไว้ในเทสต์ ไม่คำนวณซ้ำด้วย query เดียวกัน
- [ ] เทสต์: Payment และงานที่ COMPLETED ก่อนและหลังเที่ยงคืนของร้านหนึ่งวินาทีอยู่คนละเดือน โดยใช้ร้านที่ timezone ไม่ใช่ UTC
- [ ] เทสต์: งาน CANCELLED ไม่อยู่ในระยะเวลาซ่อมเฉลี่ย และ Store Damage กับ DOA ไม่อยู่ในต้นทุนความเสียหาย
- [ ] เทสต์: สิทธิ์แบบ matrix และตัวเลขไม่รวมข้อมูลของอีกร้าน
- [ ] เพิ่ม route ใน smoke test, merge และ deploy

## Comments
