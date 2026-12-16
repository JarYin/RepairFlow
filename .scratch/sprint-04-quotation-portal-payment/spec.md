# Sprint 4: Quotation, Portal และ Payment

Status: needs-triage

ช่วงเวลา: 14–27 ธ.ค. 2569 ตาม Roadmap เริ่มจริง 16 ธ.ค. 2569 (ช้ากว่าแผน 2 วันเพราะ Sprint 3 ปิด 15 ธ.ค.)

## เป้าหมาย

Work Order เดินจบตั้งแต่รับเครื่องจนส่งคืน จบเมื่อ Work Order เดินจาก RECEIVED ถึง DELIVERED บน URL จริงได้ทุกบทบาท Customer เข้าถึงงานของคนอื่นไม่ได้แม้เรียก API ตรง และอนุมัติซ้ำหรืออนุมัติใบหมดอายุไม่ได้

ขอบเขตตาม [Roadmap](../../docs/roadmap.md#sprint-4-quotation-portal-และ-payment) กฎตาม [architecture.md](../../docs/architecture.md#quotation-และ-approval), [การเงิน](../../docs/architecture.md#การเงิน), [ADR-0002](../../docs/adr/0002-synchronous-module-calls-with-shared-transaction.md), [ADR-0004](../../docs/adr/0004-jwt-in-httponly-cookies-checked-against-db.md), [ADR-0006](../../docs/adr/0006-in-app-notifications-only.md) และ [ERD](../../docs/erd.md#quotation-approval-และ-payment) หน้าจอตาม [wireframe รายละเอียด Work Order](../../docs/wireframes/work-order-detail.md) และ [Customer Portal](../../docs/wireframes/customer-portal.md)

AC ที่ตรวจรับได้ใน Sprint นี้คือ AC-11 ถึง 18, AC-26 ถึง 33, AC-35, AC-36 และส่วนที่เหลือของ AC-06 (Approval และ Payment) และ AC-16 (การจองที่เกิดจาก Approval) ส่วนสถานการณ์ในตารางปัญหาคือข้อ 1, 4, 5 และแถว "สอง Approval พร้อมกัน" ของข้อ 3 ใน [PRD](../../docs/prd.md#ปัญหาและสถานการณ์ที่พิสูจน์ได้)

## สิ่งที่ใช้ได้บน URL จริงเมื่อจบ Sprint

| ส่วน | บทบาท | พิสูจน์ด้วย |
|---|---|---|
| ออก ส่ง และออกฉบับใหม่ของ Quotation | Owner, Receptionist | integration และ E2E |
| บันทึกคำตอบแทน Customer | Owner, Receptionist | integration และ E2E |
| ลิงก์เชิญ Customer และ Customer Portal พร้อมตอบ Quotation | Owner, Receptionist ออกลิงก์ / Customer ใช้ | integration และ E2E |
| Issue, คืนของ, อะไหล่เสียในงาน และซ่อมต่อหลังของครบ (API มีแล้วจาก Sprint 3) | Owner, Technician ที่รับมอบหมาย | integration (Sprint 3) และ E2E |
| แจ้ง Customer ตอน COMPLETED และ Customer Contact Task | ระบบ / Owner, Receptionist | integration และ E2E |
| Payment, Outstanding Balance และคืนเครื่อง | Owner, Receptionist | integration และ E2E |

## การตัดสินใจของเจ้าของโปรเจกต์ (16 ธ.ค. 2569)

| คำถาม | คำตอบ |
|---|---|
| Q1 คืนเครื่องของงานที่ยกเลิก | งาน CANCELLED คิดเงินเฉพาะ Part ที่เบิกไปแล้วตามราคาใน Quotation ที่ได้รับ Approval ไม่คิดค่าแรง ถ้ายังค้างอยู่ก็ห้าม DELIVERED เหมือนงาน COMPLETED |
| Q5 ยอดของ Quotation เพิ่มเติม | บวกกับฉบับเดิมใน Outstanding Balance |
| Q5 ปฏิเสธ Quotation เพิ่มเติม | Work Order กลับไป IN_PROGRESS เพราะมี Approval และ Part ที่เบิกแล้ว ส่วนการปฏิเสธฉบับแรกยังกลับ DIAGNOSING ตาม AC-18 |
| Q6 Customer ที่มี User | ได้ Notification อย่างเดียว ไม่เกิด Customer Contact Task ส่วน Customer ที่ไม่มี User ได้ Task ตาม [architecture.md](../../docs/architecture.md#notification) |
| ช่วงที่บันทึก Payment ได้ | ตั้งแต่ Work Order มี Quotation ที่ได้รับ Approval จนก่อน DELIVERED และยอดรับต้องไม่เกิน Outstanding Balance |

## การตัดสินใจที่เอกสารต้นทางยังไม่ได้กำหนด

เจ้าของโปรเจกต์ควรทบทวนรายการนี้ ถ้าไม่เห็นด้วยให้แก้ที่นี่และแก้ตั๋วที่เกี่ยวข้อง

| เรื่อง | ที่เลือก | เหตุผล |
|---|---|---|
| สถานะ `DRAFT` | ไม่ใช้ใน MVP การออก Quotation คือการส่ง (`SENT`) ทันที | wireframe มีแค่ฟอร์มกับปุ่ม Send และฉบับที่ส่งแล้วแก้ไม่ได้อยู่แล้ว enum ยังคง `DRAFT` ไว้ตาม ERD |
| ส่ง Quotation ได้จากสถานะใด | DIAGNOSING (ฉบับแรก), IN_PROGRESS (ฉบับเพิ่มเติม) และ WAITING_FOR_APPROVAL (ฉบับใหม่ที่แทนใบที่ยังรอคำตอบ) | ตามแผนภาพสถานะ และ AC-12 |
| ฉบับใหม่แทนใบไหน | ใบ `SENT` ล่าสุดของงาน รวมใบที่หมดอายุแล้ว ทำใน transaction เดียวกับการส่ง | งานหนึ่งมีใบรอคำตอบได้ทีละใบ |
| วันหมดอายุ | กรอกเป็นวันที่ หมดเมื่อจบวันนั้นตาม timezone ของ Shop และต้องไม่ใช่วันที่ผ่านมาแล้ว | การรวมยอดใช้ timezone ของ Shop อยู่แล้ว |
| ราคาของรายการ Part | ค่าเริ่มต้นจาก `parts.unit_price_satang` พนักงานแก้ได้ก่อนส่ง แล้วเก็บเป็น snapshot | AC-11 |
| Quotation ต้องมีรายการอย่างน้อย | 1 รายการ และยอดรวมมากกว่า 0 | ใบเปล่าไม่มีอะไรให้อนุมัติ |
| ผูก Reservation กับรายการ | Reservation และ Part Request ที่เกิดจาก Approval ชี้ `quotation_item_id` และเพิ่ม `CHECK` ว่าต้องมี `quotation_item_id` หรือ `replaces_movement_id` อย่างใดอย่างหนึ่ง | ตาม[ERD](../../docs/erd.md#โมดูลและตาราง) ที่ยกมาจาก Sprint 3 |
| ยอดของงานที่ยกเลิก (Q1) | ต่อรายการ Part ในใบที่อนุมัติ: จำนวนที่ Issue สุทธิ (หัก `RETURN_UNUSED`) ของ Reservation ที่ชี้รายการนั้น ไม่เกินจำนวนในใบ คูณราคาในใบ ชิ้นทดแทนไม่มี `quotation_item_id` จึงไม่คิดเงิน ชิ้นที่แจ้ง DOA หรือเสียแล้วไม่ได้ Issue ชิ้นทดแทนยังคิดเงิน (เจ้าของโปรเจกต์ยืนยัน 17 ธ.ค. 2569) | ตรงกับ AC-24 ที่ไม่คิดเงินชิ้นทดแทน |
| จ่ายเกินยอดของงานที่ยกเลิก | Outstanding Balance ติดลบได้เฉพาะงาน CANCELLED และ DELIVERED ได้เมื่อยอด ≤ 0 หน้าแสดงยอดที่ร้านต้องคืน แต่ไม่บันทึกการคืนเงินใน MVP | มัดจำที่รับก่อนยกเลิกอาจมากกว่ายอดที่คิดจริง ระบุใน[ข้อจำกัด Portfolio](../../docs/architecture.md#ข้อจำกัดที่ต้องระบุใน-portfolio) |
| ใครออกลิงก์เชิญ Customer | Owner และ Receptionist | Owner ทำงานหน้าร้านได้ทุกอย่างตามตารางสิทธิ์ |
| ใครบันทึก Customer Contact Task | Owner และ Receptionist ส่วน Technician อ่านได้ | เป็นงานหน้าร้านแบบเดียวกับ Payment |
| Notification ถึงใครเมื่อ Customer ตอบใน Portal | Owner และ Receptionist ที่ใช้งานอยู่ และ Technician ที่รับมอบหมาย | ทั้งหน้าร้านและช่างต้องรู้ว่าทำงานต่อได้ |
| Portal แสดงเงินและรูปหรือไม่ | ไม่แสดง Payment, Outstanding Balance และรูป แสดงยอดของ Quotation | ตาม wireframe และขอบเขต MVP |
| `Idempotency-Key` | บังคับใน Approval (ทั้ง Portal และพนักงาน) และ Payment ใช้ `operation` เป็น `APPROVAL` และ `PAYMENT` การปฏิเสธใช้ conditional update อย่างเดียว ตอบซ้ำได้ 409 | ตามตารางความล้มเหลว |
| route ของ Approval | อยู่ใน `quotations` ทั้งของพนักงานและ Customer ส่วน Portal อ่านงานผ่าน `work-orders` ด้วย policy ของ Customer | `quotations` เรียก `work-orders` และ `inventory` ได้ตามกราฟโมดูล |
| Outstanding Balance port | `work-orders` ประกาศ `OutstandingBalance` และ `payments` implement ผ่าน global module แบบเดียวกับ `AllocationNotifierModule` | ตาม [architecture.md](../../docs/architecture.md#โมดูล) |

## ลำดับการล็อก

ต่อจาก[ลำดับของ Sprint 3](../sprint-03-parts-and-transactions/spec.md#ลำดับการล็อก): Idempotency key → Work Order → `quotations` ของงานนั้น → `stock_levels` เรียงตาม `part_id` → `reservations` → `part_requests` และ Payment ล็อก Work Order ก่อนคำนวณยอดเพื่อกันสองการรับเงินพร้อมกันเกินยอด

## ตั๋ว

| ตั๋ว | เรื่อง | Blocked by | Status |
|---|---|---|---|
| [01](issues/01-schema-and-route-smoke.md) | Schema ของ Sprint 4 และ smoke test ของ route ใหม่ | - | `ready-for-human` |
| [02](issues/02-quotations.md) | ออก ส่ง และแทนฉบับของ Quotation | 01 | `ready-for-human` |
| [03](issues/03-approval-and-rejection.md) | Approval และการปฏิเสธ | 02 | `ready-for-human` |
| [04](issues/04-payments-and-delivery.md) | Payment, Outstanding Balance และ DELIVERED | 03 | `ready-for-human` |
| [05](issues/05-completed-notice-and-contact-task.md) | แจ้ง Customer ตอน COMPLETED และ Customer Contact Task | 01 | `ready-for-agent` |
| [06](issues/06-web-quotation.md) | หน้าจอ Quotation และการบันทึกแทน | 03 | `ready-for-agent` |
| [07](issues/07-web-parts-in-work.md) | หน้าจอ Issue คืนของ อะไหล่เสีย และซ่อมต่อ | 03 | `ready-for-agent` |
| [08](issues/08-web-payment-and-contact.md) | หน้าจอ Payment, คืนเครื่อง และ Customer Contact Task | 04, 05 | `ready-for-agent` |
| [09](issues/09-customer-invite-and-login.md) | ลิงก์เชิญ Customer และการล็อกอินของ Customer | 01 | `ready-for-human` |
| [10](issues/10-portal-api.md) | API ของ Customer Portal | 03, 09 | `ready-for-human` |
| [11](issues/11-portal-web.md) | หน้า Customer Portal | 10 | `ready-for-agent` |
| [12](issues/12-full-workflow-e2e.md) | E2E RECEIVED ถึง DELIVERED ทุกบทบาท | 06, 07, 08, 11 | `ready-for-agent` |
| [13](issues/13-close-sprint-4.md) | ปิด Sprint 4 บน production | 12 | `needs-triage` |

## เวลาและการตัดงาน

เหลือเวลาถึง 27 ธ.ค. และ[กติกา](../../docs/roadmap.md#เมื่อทำไม่ทัน)ห้ามขยายวันจบ วันที่ 27 ธ.ค. คือจบสัปดาห์ที่ 8 ด้วย ถ้า Work Order ยังเดินจาก RECEIVED ถึง DELIVERED ไม่ได้ ต้องตัด billing ของ Sprint 5 ก่อนรายการอื่นตาม[ลำดับการตัด](../../docs/architecture.md#แผนและลำดับการตัดงาน)

- **ทำก่อน:** 01 → 02 → 03 → 04 → 05 แล้วหน้าจอ 06 → 07 → 08 เพราะพนักงานบันทึกแทน Customer ได้ Workflow จึงเดินจบบน URL จริงได้โดยยังไม่มี Portal
- **ทำต่อ:** 09 → 10 → 11 → 12 ซึ่งเป็นเงื่อนไขจบเรื่อง Customer
- **Deploy:** merge เข้า `main` ทีละตั๋วตั้งแต่ตั๋ว 01 ไม่รวมทั้ง Sprint ไว้ใน branch เดียวตามบทเรียนของ [Sprint 3](../../docs/sprints/sprint-03.md#สิ่งที่จะปรับใน-sprint-ถัดไป)
- **ตัดก่อนถ้าไม่ทัน:** การจ่ายบางส่วน (ลำดับที่ 2 ของ[ลำดับการตัด](../../docs/architecture.md#แผนและลำดับการตัดงาน)) โดยให้ Payment ต้องเท่ากับ Outstanding Balance ตามด้วยตัวกรองงานที่มี Customer Contact Task ค้างในหน้ารายการ
- **ห้ามตัด:** Approval เป็น transaction เดียว, การกันอนุมัติซ้ำและใบหมดอายุ, และการกันข้าม Customer เพราะเป็นเงื่อนไขจบ Sprint

## สิ่งที่ต้องทำระหว่างทาง

- จดจุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอลง Comments ของตั๋วทันทีที่เจอ (ค้างมาสอง Sprint แล้ว)
- อัปเดตเอกสารที่ยังมีป้าย Q1, Q5, Q6 ([wireframe](../../docs/wireframes/README.md#คำถามเปิดที่แต่ละหน้าทำเครื่องหมายไว้), [ERD](../../docs/erd.md#เรื่องที่ต้องตัดสินใจ), GLOSSARY) ในตั๋วที่ทำเรื่องนั้น

## ที่ยังไม่ทำ

- การบันทึกการคืนเงิน (ระบุเป็นข้อจำกัดใน Portfolio)
- ค้น Audit Log และ Dashboard (Sprint 5)
- สิทธิ์ของ Expired Shop และ Suspended Shop ต่อ Quotation และ Portal (Sprint 5 ตาม AC-05)
- ลบ `idempotency_keys` เก่า (Cron ใน Sprint 6)

## งานค้างจาก Sprint ก่อน

[ตั๋ว 04–10 และ 14 ของ Sprint 1](../sprint-01-foundation/issues/) ยังเปิดอยู่ รวมถึงการถอนโมดูล `spike` ไม่นับเป็นตั๋วของ Sprint นี้ แต่ควรปิดถ้ามีเวลาเหลือ
