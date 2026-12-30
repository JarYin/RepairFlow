# 10: API ของ Customer Portal

**Blocked by:** 03, 09

**Status:** ready-for-human

- [x] Customer อ่านรายการ Work Order ของตนเอง (ผ่าน Device ที่ `customer_id` ตรงกับ User) พร้อม Device, สถานะ, Promised Date และ Technician (AC-09)
- [x] Customer อ่านรายละเอียดงาน, Status History และ Quotation ของตนเอง ไม่เห็นรูป Payment Outstanding Balance ต้นทุน และ Audit Log
- [x] งานของ Customer อื่นตอบ 404 เหมือนไม่มีงานนั้น (AC-04)
- [x] Customer ตอบ Quotation ของตนเองผ่าน service ของ[ตั๋ว 03](03-approval-and-rejection.md) ด้วย `channel = 'PORTAL'` และ `decided_by_customer_id` ของตนเอง พร้อม `Idempotency-Key` (AC-13, AC-06)
- [x] งาน DELIVERED ยังเห็น Status History ครบ (AC-32)
- [x] policy ของ Customer อยู่ใน policy function ของ `work-orders` และ `quotations`
- [x] เทสต์: Customer A เรียก API ด้วย ID งาน, Quotation และ Device ของ Customer B ทุก route ถูกปฏิเสธและไม่เห็นข้อมูล (ตารางปัญหาข้อ 1)
- [x] เทสต์: Customer ตอบใบที่หมดอายุ ตอบซ้ำ และตอบใบของคนอื่นไม่ได้ และอีกร้านเข้าถึงไม่ได้
- [x] เพิ่ม route ใน smoke test
- [x] merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (20 ธ.ค. 2569): [`portal.integration-spec.ts`](../../../apps/api/test/portal.integration-spec.ts) (34 เทสต์), [`customer-role.integration-spec.ts`](../../../apps/api/test/customer-role.integration-spec.ts), integration ทั้งชุด (871), unit, API e2e, lint, depcruise และ smoke ของ route กับ stack ในเครื่อง ไม่มี migration ใหม่ ยังไม่ได้ merge หรือ deploy เจ้าของโปรเจกต์ต้องอ่านโค้ดส่วนที่ตัดสินว่างานเป็นของ Customer คนไหน (`WorkOrdersService.findOwn`) เพราะเป็นด่านกันข้าม Customer

route สำหรับ [ตั๋ว 11](11-portal-web.md) (ทั้งหมดอยู่ใต้ `/api/portal`, ตอบเฉพาะบทบาท `CUSTOMER` พนักงานเรียกได้ 403, ไม่ล็อกอิน 401, ชนิดอยู่ใน `packages/contracts/src/portal.ts` และ OpenAPI):

| route | ตอบ | รูปแบบ |
|---|---|---|
| `GET /api/portal/work-orders?page=1` | 200 | `{ items, total, page, pageSize }` ใหม่ก่อน 20 รายการต่อหน้า แต่ละรายการ `{ id, number, status, technician: { displayName } \| null, device: { id, brand, model, serialNumber }, promisedDate, createdAt }` |
| `GET /api/portal/work-orders/{id}` | 200 | รายการข้างบนบวก `problemDescription` และ `history: [{ from, to, changedAt }]` ใหม่ก่อน ครบแม้ DELIVERED (AC-32) |
| `GET /api/portal/work-orders/{id}/quotations` | 200 | `[{ id, status, totalSatang, sentAt, expiresOn, expired, canAnswer, items: [{ kind, description, quantity, unitPriceSatang }], decision: { channel, decidedAt } \| null }]` ใหม่ก่อน `canAnswer` คือ `SENT`, ยังไม่หมดอายุ และงานรอคำตอบ ใช้ตัดสินว่าแสดงปุ่มหรือไม่ |
| `POST /api/portal/work-orders/{id}/quotations/{quotationId}/approval` | 201 | ต้องมี header `Idempotency-Key` ไม่มี body ตอบรายการ Quotation ของงานรูปแบบเดียวกับข้างบน |
| `POST /api/portal/work-orders/{id}/quotations/{quotationId}/rejection` | 200 | ไม่มี body ไม่ใช้ `Idempotency-Key` ตอบรายการ Quotation เช่นกัน |

หลังตอบ ให้ดึง `GET .../{id}` ใหม่เพื่อเอาสถานะงาน (IN_PROGRESS, WAITING_FOR_PARTS หรือ DIAGNOSING) Notification ของ Customer ใช้ `GET /api/notifications` เดิม

error ที่ Portal ต้องแสดง: 404 `NOT_FOUND` (งานของคนอื่นหรือไม่มีงานนั้น ข้อความและ body เหมือนกัน), 409 `QUOTATION_ALREADY_ANSWERED`, `QUOTATION_EXPIRED`, `QUOTATION_SUPERSEDED`, `NOT_WAITING_FOR_APPROVAL`, 400 `IDEMPOTENCY_KEY_REQUIRED`, 422 `IDEMPOTENCY_KEY_REUSED` (key เดิมกับใบอื่น)

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- แยก route ของ Customer ไว้ใต้ `/api/portal` และแยก controller (`PortalWorkOrdersController` ใน `work-orders`, `PortalQuotationsController` ใน `quotations`) แทนที่จะเปิด route ของพนักงานให้ Customer ด้วยการกรอง เพื่อให้ route ของพนักงานปฏิเสธ Customer ทั้งหมดต่อไป (matrix ของตั๋ว 09) และให้ข้อมูลที่ Customer เห็นสร้างทีละฟิลด์ ฟิลด์ใหม่ของ Work Order หรือ Quotation จึงไม่หลุดไปถึง Customer เอง เทสต์เทียบรูปแบบทั้งก้อนและค้นคำต้องห้ามในทุก response (image, payment, outstanding, balance, cost, audit, repairNotes, cancellationReason, changedBy, recordedBy, partId)
- Customer ไม่เห็นชื่อพนักงานที่เปลี่ยนสถานะหรือบันทึกคำตอบ ไม่เห็น `repairNotes` และ `cancellationReason` (ข้อความภายในของร้าน) และไม่เห็น Part id ใน Quotation เห็นชื่อ Technician เพราะ AC-09 ถ้าเจ้าของโปรเจกต์อยากให้เห็นเหตุผลที่ยกเลิก ต้องเพิ่มเอง
- `Actor` มี `customerId` ใหม่ (`null` สำหรับพนักงาน) อ่านจาก `users.customer_id` ทุก request งานเป็นของ Customer เมื่อ Customer ของ Device ในงานตรงกับ `actor.customerId` ถ้าไม่ตรงตอบ 404 เหมือนไม่มีงานนั้น การล็อกงาน (`FOR NO KEY UPDATE`) ทำหลังรู้แล้วว่าเป็นของตน Customer จึงล็อกงานของคนอื่นไม่ได้
- Approval ของ Portal ใช้ขั้นตอนเดียวกับของพนักงานทุกขั้น (`approveOf` ที่แยกออกมาจาก `approve`) ต่างกันที่ `channel = 'PORTAL'`, `decided_by_customer_id` คือ Customer ที่ล็อกอิน (ไม่ใช่ค่าที่หาจาก Device) และไม่เก็บผู้บันทึก ใช้ `operation = 'APPROVAL'` กับ Idempotency เดิม คำตอบที่เก็บไว้เป็นรูปแบบของ Portal Notification และ Audit Log ใช้ User ของ Customer เป็นผู้กระทำ ถึง Owner, Receptionist และ Technician ที่รับมอบหมายเหมือนเดิม
- policy: `canUsePortal` และ `ownsWorkOrder` ใน `work-orders.policy.ts`, `canViewOwnQuotations` และ `canAnswerOwn` ใน `quotations.policy.ts` `customers` เพิ่ม `deviceIdsOfCustomer`
- Quotation ที่เป็น `DRAFT` ไม่แสดงให้ Customer (ยังไม่มีการใช้ใน MVP)
- ยังไม่ได้ทำ: สิทธิ์ของ Expired Shop (ตอบได้) และ Suspended Shop (ใช้ไม่ได้) ตามขอบเขต Sprint 5 ส่วน Suspended มี guard เดิมที่ปฏิเสธทุกคนในร้านอยู่แล้ว

จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ:

- เทสต์ตั้งใจเขียนก่อนโค้ด แต่ `pnpm install` ใน worktree ใช้เวลา 6 นาทีและเทสต์รันไม่ได้ก่อนเขียนโค้ด จึงไม่ได้เห็นสถานะ red ก่อน ชดเชยด้วยการปิดการตรวจเจ้าของงานชั่วคราว (`if (false && ...)`) เทสต์ 404 ของงานคนอื่นล้ม 3 ข้อ แล้วคืนโค้ด
- เทสต์ที่ว่า Customer ที่ยังไม่มีงานต้องได้รายการว่างต้องลบ Work Order ผ่านฐานข้อมูลตรง ๆ เพราะไม่มี route ที่สร้าง Customer โดยไม่มีงาน
- สองคำตอบพร้อมกัน (อนุมัติ 2 ครั้ง + ปฏิเสธ 1 ครั้ง) ได้คำตอบเดียว ที่เหลือ 409 `QUOTATION_ALREADY_ANSWERED` มีเทสต์ แต่ยังไม่ได้เทสต์สองการอนุมัติพร้อมกันต่อ Part ชิ้นสุดท้ายผ่าน Portal (เทสต์ของตั๋ว 03 ครอบ service เดียวกันแล้ว)

Merge ใน [PR #13](https://github.com/JarYin/RepairFlow/pull/13) และ deploy สำเร็จเมื่อ 28 ธ.ค. 2569 ([ผล deploy](https://github.com/JarYin/RepairFlow/actions/runs/52328229059)) เจ้าของโปรเจกต์ยืนยันว่าอ่านโค้ดของตั๋วนี้แล้วเมื่อ 28 ธ.ค. 2569
