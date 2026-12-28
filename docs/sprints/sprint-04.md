# Sprint 4: Quotation, Portal และ Payment

ตามแผนคือ 14–27 ธ.ค. 2569 เริ่มทำจริง 16 ธ.ค. โค้ดของตั๋ว 01–12 เสร็จครบเมื่อ 20 ธ.ค. 2569 แต่ **Sprint นี้ยังไม่ได้ปิดบน production** ตั๋ว 01–04 merge เข้า `main` แล้ว ส่วนตั๋ว 05–12 อยู่บน branch `s04/integration` เท่านั้น ยังไม่ได้ merge, deploy หรือตรวจบน URL จริง และไม่มีผลการเดิน Work Order บน production ในบันทึกนี้

## เป้าหมาย

Work Order เดินจบตั้งแต่รับเครื่องจนส่งคืน จบเมื่อ Work Order เดินจาก RECEIVED ถึง DELIVERED บน URL จริงได้ทุกบทบาท Customer เข้าถึงงานของคนอื่นไม่ได้แม้เรียก API ตรง และอนุมัติซ้ำหรืออนุมัติใบหมดอายุไม่ได้ ([spec](../../.scratch/sprint-04-quotation-portal-payment/spec.md)) เงื่อนไขจบที่ว่า "บน URL จริง" **ยังไม่ผ่าน**

## สิ่งที่เสร็จ

คอลัมน์สถานะแยกสองอย่างที่ Sprint 3 รวมกัน: "merge แล้ว" คือรวมเข้า `main` ผ่าน PR ส่วน "อยู่บน integration" คือโค้ดและเทสต์ผ่านในเครื่องแต่ยังไม่เข้า `main` เทสต์ทั้งหมดในตารางนี้รันในเครื่อง ตั๋ว 05–12 ยังไม่เคยรันใน CI เพราะยังไม่มี PR

| งาน | สถานะ | หลักฐาน |
|---|---|---|
| Schema ของ Sprint (`quotations`, `quotation_items`, `approvals`, `payments`, `customer_contact_tasks`), RLS, ที่มาของ Reservation และ Part Request, smoke test ของ route | merge แล้ว ([PR #9](https://github.com/JarYin/RepairFlow/pull/9)) | [ตั๋ว 01](../../.scratch/sprint-04-quotation-portal-payment/issues/01-schema-and-route-smoke.md), [`0005_quotations_and_payments.sql`](../../apps/api/drizzle/0005_quotations_and_payments.sql) |
| ออก ส่ง และแทนฉบับของ Quotation | merge แล้ว ([PR #10](https://github.com/JarYin/RepairFlow/pull/10)) | [ตั๋ว 02](../../.scratch/sprint-04-quotation-portal-payment/issues/02-quotations.md), [`quotations.integration-spec.ts`](../../apps/api/test/quotations.integration-spec.ts) |
| Approval เป็น transaction เดียวที่จองอะไหล่และเปลี่ยนสถานะ, การปฏิเสธ, บันทึกแทน Customer | merge แล้ว ([PR #11](https://github.com/JarYin/RepairFlow/pull/11)) | [ตั๋ว 03](../../.scratch/sprint-04-quotation-portal-payment/issues/03-approval-and-rejection.md), [`approvals.integration-spec.ts`](../../apps/api/test/approvals.integration-spec.ts) |
| Payment, Outstanding Balance, DELIVERED, ยอดของงานที่ยกเลิก | merge แล้ว ([PR #12](https://github.com/JarYin/RepairFlow/pull/12)) | [ตั๋ว 04](../../.scratch/sprint-04-quotation-portal-payment/issues/04-payments-and-delivery.md), [`payments.integration-spec.ts`](../../apps/api/test/payments.integration-spec.ts) |
| แจ้ง Customer ตอน COMPLETED และ Customer Contact Task | อยู่บน integration | [ตั๋ว 05](../../.scratch/sprint-04-quotation-portal-payment/issues/05-completed-notice-and-contact-task.md), [`completed-notice.integration-spec.ts`](../../apps/api/test/completed-notice.integration-spec.ts) |
| หน้าจอ Quotation และการบันทึกแทน | อยู่บน integration | [ตั๋ว 06](../../.scratch/sprint-04-quotation-portal-payment/issues/06-web-quotation.md), [`quotations.spec.ts`](../../apps/web/e2e/quotations.spec.ts) |
| หน้าจอ Issue คืนของ อะไหล่เสีย และซ่อมต่อ | อยู่บน integration | [ตั๋ว 07](../../.scratch/sprint-04-quotation-portal-payment/issues/07-web-parts-in-work.md), [`parts-in-work.spec.ts`](../../apps/web/e2e/parts-in-work.spec.ts) |
| หน้าจอ Payment, คืนเครื่อง, Customer Contact Task และตัวกรองงานที่รอติดต่อ | อยู่บน integration | [ตั๋ว 08](../../.scratch/sprint-04-quotation-portal-payment/issues/08-web-payment-and-contact.md), [`payments.spec.ts`](../../apps/web/e2e/payments.spec.ts) |
| ลิงก์เชิญ Customer และการล็อกอินของ Customer, เทสต์ที่ทุก controller ปฏิเสธบทบาท `CUSTOMER` | อยู่บน integration | [ตั๋ว 09](../../.scratch/sprint-04-quotation-portal-payment/issues/09-customer-invite-and-login.md), [`customer-access.integration-spec.ts`](../../apps/api/test/customer-access.integration-spec.ts) (28 เทสต์), [`customer-role.integration-spec.ts`](../../apps/api/test/customer-role.integration-spec.ts) |
| API ของ Customer Portal: อ่านงานของตน, ตอบ Quotation, งานของคนอื่นตอบ 404 | อยู่บน integration | [ตั๋ว 10](../../.scratch/sprint-04-quotation-portal-payment/issues/10-portal-api.md), [`portal.integration-spec.ts`](../../apps/api/test/portal.integration-spec.ts) (34 เทสต์) |
| หน้า Customer Portal | อยู่บน integration | [ตั๋ว 11](../../.scratch/sprint-04-quotation-portal-payment/issues/11-portal-web.md), [`portal.spec.ts`](../../apps/web/e2e/portal.spec.ts) |
| E2E สี่เรื่อง: RECEIVED ถึง DELIVERED ทุกบทบาท (AC-36), Quotation เพิ่มเติมที่ถูกปฏิเสธ, ยกเลิกหลังเบิกบางส่วน, Customer เปิดงานของคนอื่น | อยู่บน integration | [`full-workflow.spec.ts`](../../apps/web/e2e/full-workflow.spec.ts) ([ตั๋ว 12](../../.scratch/sprint-04-quotation-portal-payment/issues/12-full-workflow-e2e.md)) |
| ทุก AC ของ Sprint นี้มีเทสต์ที่ชื่ออ้างรหัส AC | อยู่บน integration | [`ac-coverage.spec.ts`](../../apps/api/test/ac-coverage.spec.ts) อ่านชื่อเทสต์ทั้ง repo และล้มถ้า AC ข้อใดไม่มี (ตรวจเฉพาะว่าชื่ออ้างรหัส ไม่ได้ตรวจว่าเทสต์ครบความหมาย) |
| รัน unit, integration, API e2e และ Playwright ทั้งชุดซ้ำ 3 รอบ ผ่านทุกรอบ | ในเครื่อง | [ตั๋ว 12](../../.scratch/sprint-04-quotation-portal-payment/issues/12-full-workflow-e2e.md) (ใช้ฐาน `repairflow_s12` และ `--testTimeout 60000 --hookTimeout 60000` ดู[สิ่งที่ไม่เสร็จ](#สิ่งที่ไม่เสร็จ)) |

### AC ที่มีเทสต์

AC ตามขอบเขตของ Sprint นี้คือ AC-06 (ส่วน Approval และ Payment), AC-11 ถึง 18, AC-26 ถึง 33, AC-35 และ AC-36 ตารางด้านล่างย่อจาก[ตาราง AC ของตั๋ว 12](../../.scratch/sprint-04-quotation-portal-payment/issues/12-full-workflow-e2e.md) ซึ่งมีชื่อเทสต์ครบทุกข้อ ทั้งหมดผ่านในเครื่องเท่านั้น

| AC | ระดับ |
|---|---|
| AC-06 (Approval, Payment), AC-11, AC-12, AC-13, AC-15, AC-17, AC-18, AC-26 | Integration และ E2E |
| AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-33, AC-35 | Integration และ E2E |
| AC-14 (error กลาง transaction ไม่เหลืออะไร) | Integration อย่างเดียว เพราะฉีด error ได้แค่ในระดับนั้น |
| AC-16 (การจองจาก Approval) | Integration (`approvals`, `portal`, `failure-table` แถว 5) |
| AC-36 | E2E อย่างเดียว ([`full-workflow.spec.ts`](../../apps/web/e2e/full-workflow.spec.ts)) |

สถานการณ์ในตารางปัญหาของ PRD ที่ Sprint นี้ต้องพิสูจน์ (ข้อ 1, 4, 5 และ "สอง Approval พร้อมกัน" ของข้อ 3) มีเทสต์ใน `portal`, `approvals` และ `completed-notice` ตามที่ตั๋ว 03, 05 และ 10 ระบุ ยกเว้นสองการอนุมัติพร้อมกันต่อ Part ชิ้นสุดท้ายผ่าน Portal ที่ตั๋ว 10 ยังไม่ได้เทสต์ (เทสต์ของตั๋ว 03 ครอบ service เดียวกัน)

## สิ่งที่ไม่เสร็จ

- **ยังไม่ปิดบน production:** กำหนดจบ 27 ธ.ค. ผ่านไปแล้ว ตั๋ว 13 ยังเปิดอยู่ ยังไม่ได้เดิน Work Order จาก RECEIVED ถึง DELIVERED ตาม AC-36 บน URL จริง และยังไม่ได้ตรวจว่า Customer เปิดงานของคนอื่นไม่ได้และอนุมัติซ้ำหรือใบหมดอายุไม่ได้บน URL จริง ทั้งสองข้อเป็นเงื่อนไขจบของ Sprint นี้
- **ตั๋ว 05–12 ไม่ได้ merge และไม่ได้ deploy:** spec สั่งให้ merge เข้า `main` ทีละตั๋ว ทำตามนั้นเฉพาะ 4 ตั๋วแรก (PR #9–#12 ระหว่าง 16–17 ธ.ค.) หลังจากนั้นตั๋ว 05–12 ถูกทำใน branch แยกแล้วรวมเข้า `s04/integration` ทั้งหมดในวันที่ 20 ธ.ค. โดยไม่มี PR ต่อตั๋ว spec ระบุไว้ว่าให้ merge ทีละตั๋วตามบทเรียนของ [Sprint 3](sprint-03.md#สิ่งที่จะปรับใน-sprint-ถัดไป) แต่ไม่ได้ทำต่อจากตั๋ว 04 ตั๋ว 05–11 ยังมีข้อ "merge และ deploy" ที่ไม่ได้ติ๊ก ในตั๋วไม่มีบันทึกเหตุผล
- **ผลของข้อข้างบนต่อ production:** เท่าที่ตั๋วบันทึก เมื่อ deploy ตั๋ว 04 แล้ว Payment ทำได้ผ่าน API เท่านั้น งานที่มี Approval และยังไม่ได้จ่ายจะไม่มีปุ่ม DELIVERED บนหน้าเว็บจนกว่าตั๋ว 08 จะ deploy ([ตั๋ว 04](../../.scratch/sprint-04-quotation-portal-payment/issues/04-payments-and-delivery.md)) และหน้าจอ Quotation, Payment, Portal (ตั๋ว 06, 08, 09 ฝั่งเว็บ, 11) ยังไม่อยู่บน `main` กติกาใน[แผนและลำดับการตัดงาน](../architecture.md#แผนและลำดับการตัดงาน)คือถ้า Work Order ยังเดินจาก RECEIVED ถึง DELIVERED ไม่ได้เมื่อจบสัปดาห์ที่ 8 (27 ธ.ค.) ให้ตัด billing ก่อน ยังไม่ได้ตัดสินใจเรื่องนี้ เพราะผลขึ้นกับว่า deploy และตรวจบน production แล้วเดินได้หรือไม่
- **เจ้าของโปรเจกต์ยังไม่ได้อ่านโค้ด `ready-for-human`:** ตั๋ว 01, 02, 03, 04, 09 และ 10 เป็น `ready-for-human` ตั๋ว 09 และ 10 ที่ยังไม่ merge ระบุจุดที่เจ้าของต้องอ่านไว้แล้ว (`UsersService.issueCustomerLink`, `CustomersService.issueAccessLink`, `WorkOrdersService.findOwn`) ใน Comments ของทั้งหกตั๋วไม่มีบันทึกว่าเจ้าของอ่านแล้ว ต่างจาก Sprint 3 ที่มีวันยืนยัน ตั๋ว 05 ยังระบุให้อ่านส่วนที่ตัดสินว่า Customer "มี User" ด้วยทั้งที่เป็น `ready-for-agent`
- **ไม่มีหลักฐานของการ deploy ตั๋ว 01–04:** ข้อ "merge และ deploy" ของตั๋ว 01–04 ติ๊กแล้ว (commit [`8c667f2`](https://github.com/JarYin/RepairFlow/commit/8c667f2) ติ๊กของตั๋ว 03 และ 04) แต่ Comments ไม่มีลิงก์ผลรัน Deploy หรือผลตรวจบน production และ Comments ของตั๋ว 01–04 ยังเขียนว่า "ยังไม่ได้ merge หรือ deploy" ตามเวลาที่เขียน บันทึกนี้ไม่ได้ตรวจซ้ำ จึงไม่อ้างอะไรเกี่ยวกับ production เพิ่ม
- **รันชุดเทสต์ใต้โหลดต้องเพิ่ม timeout:** ตั๋ว 12 รัน integration ด้วย `--testTimeout 60000 --hookTimeout 60000` ตั้งแต่รอบแรก จึงไม่ทราบว่าค่าเริ่มต้นจะล้มหรือไม่ ส่วน CI สั่ง `pnpm test:integration` โดยไม่ใส่ค่านี้ ([`ci.yml`](../../.github/workflows/ci.yml)) และ `vitest.config.integration.ts` ไม่ได้ตั้ง timeout ดังนั้นชุดเทสต์ 05–12 อาจล้มใน CI ต้องรู้ตอนเปิด PR
- **Playwright เริ่ม API ไม่ขึ้นเป็นครั้งคราว** และ **Next.js build ล้มด้วย `SecurityFatalError`:** ดู[Bug ที่น่าสนใจ](#bug-ที่น่าสนใจ) ยังไม่ทราบสาเหตุของข้อแรก และยังไม่ได้ตัดสินเรื่องการอัปเกรด Next.js
- **ตั๋วค้างของ Sprint 1:** ไม่มีตั๋วหรือ commit ของ Sprint นี้ที่แตะ ตั๋ว 04–10 และ 14 (ยังไม่ได้ตรวจสถานะของตั๋วเหล่านั้นอีกครั้ง) และโมดูล `spike` ยังอยู่ใน [`apps/api/src/spike`](../../apps/api/src/spike/)

ไม่มีงานที่ตัดออกจากขอบเขต: สองรายการที่ spec ให้ตัดก่อนถ้าไม่ทัน (การจ่ายบางส่วนและตัวกรองงานที่มี Customer Contact Task ค้าง) ทำเสร็จทั้งคู่ใน[ตั๋ว 04](../../.scratch/sprint-04-quotation-portal-payment/issues/04-payments-and-delivery.md) และ[ตั๋ว 08](../../.scratch/sprint-04-quotation-portal-payment/issues/08-web-payment-and-contact.md)

## Bug ที่น่าสนใจ

- **Customer เห็นได้ว่า Work Order id นั้นมีอยู่จริง:** `POST /work-orders/{id}/parts/issues`, `.../returns` และ `.../defects` ค้น Work Order ก่อนตรวจสิทธิ์ Customer จึงตอบ 404 แทน 403 เทสต์ที่อ่านทุก route จาก Nest ([`customer-role.integration-spec.ts`](../../apps/api/test/customer-role.integration-spec.ts)) เจอตอนทำตั๋ว 09 route เหล่านี้มาจาก Sprint 3 ที่ขึ้น production แล้ว ส่วนการแก้อยู่ในตั๋ว 09 ที่ยังไม่ merge ตั๋วไม่ได้บอกว่าช่องนี้ถูกใช้ได้จริงบน production หรือไม่
- **เชิญ Customer ครั้งแรกพร้อมกันสองคำขอ:** ตั๋ว 09 บันทึกไว้ว่าคนที่สองได้ 409 `LOGIN_ID_TAKEN` "ไม่ได้ทำให้ถึงขั้นเสียหาย" แต่รีวิวโค้ดจำลองซ้ำด้วย 6 คำขอพร้อมกันได้ 201 สอง 409 สี่ และข้อความผิด (ชน `UNIQUE (shop_id, customer_id)` ที่ถูกรายงานเป็น `LOGIN_ID_TAKEN`) แก้ด้วยการล็อกแถว Customer ก่อนอ่าน ([`226f1fe`](https://github.com/JarYin/RepairFlow/commit/226f1fe)) เทสต์ concurrent เห็นล้มก่อนแก้
- **ยอดของงานที่ยกเลิกกลับเป็นยอดเต็มเมื่อ DELIVERED:** สูตรฉบับแรกดูจากสถานะ `CANCELLED` พอเปลี่ยนเป็น DELIVERED ยอดที่ร้านต้องคืนกลายเป็นยอดค้าง แก้ให้ดู `cancellation_reason` ([ตั๋ว 04](../../.scratch/sprint-04-quotation-portal-payment/issues/04-payments-and-delivery.md))
- **Migration `0005` ล้มถ้าฐานมี Reservation หรือ Part Request เดิม:** production ไม่มีแถวเหล่านี้ตามที่ตั๋ว 01 ระบุ แต่ฐาน local มีแถวจากเทสต์ จึงต้องเปลี่ยนชื่อฐานเป็น `repairflow_before_0005` แล้วสร้างใหม่ ถ้าฐานของที่อื่นมีแถวเหล่านี้ migration จะล้ม
- **E2E ผ่านเร็วเกินจริง:** เทสต์ของตั๋ว 08 รอข้อความ "ซ่อมเสร็จ" ซึ่งตรงกับตัวปุ่มเอง จึงผ่านก่อนการเปลี่ยนสถานะเสร็จ แก้ให้รอจนปุ่มหาย ([`80a8e95`](https://github.com/JarYin/RepairFlow/commit/80a8e95)) ส่วนในตั๋ว 12 สองเรื่องล้มเพราะสมมติผิดว่า Status History เรียงเก่าไปใหม่ (หน้าจอเรียงใหม่สุดก่อน) แก้ที่เทสต์
- **Playwright เริ่ม API ไม่ขึ้นเป็นครั้งคราว** (`Process from config.webServer was not able to start`): เจอในตั๋ว 01, 08 และ 12 อาการเดียวกับที่บันทึกใน[Sprint 3](sprint-03.md#bug-ที่น่าสนใจ) ตั๋ว 12 ลองแยกแล้ว: เกิดในความพยายามแรกของทุกรอบที่รันต่อจากรอบก่อนทันที ผ่านและล้มสลับกัน ไม่มีพอร์ตค้าง รอ 15 วินาทีแล้วรันใหม่ผ่านทุกครั้ง ยังไม่ทราบสาเหตุ และยังไม่ได้ตรวจใน CI
- **`pnpm build` ล้มด้วย `SecurityFatalError` ของ Next.js:** ล้มครั้งแรกของตั๋ว 12 รันซ้ำผ่าน ไม่ได้รัน `next upgrade` Next.js แจ้งว่าเวอร์ชันนี้มีช่องโหว่ที่ประกาศแล้ว ตั๋ว 12 ให้เจ้าของโปรเจกต์ตัดสินเรื่องอัปเกรด ยังไม่ได้ตัดสิน และยังไม่ได้ตรวจใน CI

## จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ

Sprint นี้จดไว้ใน Comments ของตั๋วระหว่างทางเป็นส่วนใหญ่ ต่างจาก Sprint 2–3 แต่ตั๋ว 01, 02, 03, 06 และ 07 ไม่มีรายการในหัวข้อนี้ ที่ต้องบอกให้ชัดคือ **รายการด้านล่างมาจากเทสต์ เครื่องมือ (dependency-cruiser) และรีวิวโค้ด ไม่ใช่จากการที่เจ้าของโปรเจกต์อ่านโค้ดทีละบรรทัด** เพราะเจ้าของยังไม่ได้อ่านตั๋ว `ready-for-human` ของ Sprint นี้ จึงยังไม่มีบันทึกว่าแก้อะไรจากการอ่านนั้น

| ตั๋ว | สิ่งที่ AI เสนอ | สิ่งที่ตรวจเจอและแก้ |
|---|---|---|
| 04 | สูตรยอดงานยกเลิกดูจากสถานะ `CANCELLED` | รีวิวเจอว่ายอดกลับเป็นยอดเต็มเมื่อ DELIVERED เปลี่ยนไปดู `cancellation_reason` และเพิ่มเทสต์ |
| 04 | ตามสูตรใน spec งานยกเลิกยังคิดเงิน Part ที่แจ้ง DOA หรือเสียแล้วไม่ได้ Issue ชิ้นทดแทน ซึ่งขัดกับ AC-25 "DOA ไม่คิดเงิน" | เจ้าของโปรเจกต์ตัดสินเมื่อ 17 ธ.ค. 2569 ให้คงตาม spec มีเทสต์ล็อกพฤติกรรม และเพิ่มข้อยกเว้นในข้อ AC-25 ของ [PRD](../prd.md) |
| 05 | `CompletionNotice` ใช้ `import type` ของ `WorkOrderRecord` | dependency-cruiser จับวงจรไฟล์ `completion-notice` ↔ `work-orders.service` แก้ให้ `CompletionNotice` ประกาศ type ที่ต้องใช้เอง |
| 05 | เทสต์ "ล้มกลางทาง" | ออกแบบให้ล้มที่ Audit Log ของ `work_order.status_changed` (ขั้นสุดท้าย) เพื่อพิสูจน์ว่า Notification และ Task ที่เขียนไปแล้วย้อนกลับ แล้วลองเปลี่ยนซ้ำว่าไม่มีของค้าง |
| 08 | E2E รอข้อความ "ซ่อมเสร็จ" หลังกดปุ่ม | ข้อความเดียวกับตัวปุ่ม จึงผ่านก่อนเวลา แก้ให้รอปุ่มหาย ([`80a8e95`](https://github.com/JarYin/RepairFlow/commit/80a8e95)) |
| 09 | เทสต์ matrix ที่อ่านทุก route จาก Nest | เจอ route ของ Issue, คืนของ และอะไหล่เสียที่ตอบ 404 แทน 403 ต่อ Customer เพิ่มการปฏิเสธก่อนค้น |
| 09 | บันทึกว่าการเชิญพร้อมกันสองคำขอ "ไม่ถึงขั้นเสียหาย" | รีวิวจำลองซ้ำได้จริงและแก้ด้วยการล็อก Customer (ดู Bug) |
| 10 | เทสต์เขียนก่อนโค้ด | ไม่ได้เห็นสถานะ red เพราะ `pnpm install` ใน worktree ใช้ 6 นาที ชดเชยด้วยการปิดการตรวจเจ้าของงานชั่วคราว (`if (false && ...)`) เทสต์ 404 ของงานคนอื่นล้ม 3 ข้อ แล้วคืนโค้ด |
| 11 | เทสต์แรกของ Portal | ล้มเพราะ setup ของเทสต์ (Technician ที่เชิญแล้วยังไม่ตั้งรหัสผ่านถูกมอบหมายงานไม่ได้ และอ่าน Status History ก่อนโหลดเสร็จ) แก้ที่เทสต์ ไม่ได้ลดสิ่งที่ตรวจ ไม่ได้เห็น red ก่อนเขียนหน้า เพราะ `pnpm install` ใน worktree ใช้เกือบ 9 นาที |
| 12 | E2E ที่ออกแบบให้ผ่านได้ทันที | ตรวจว่าไม่หลวม: เทียบ Status History ทั้งรายการ (ล้มจริงเมื่อลำดับผิด) เทียบค่าเงินเป็นตัวเลขเต็ม ตรวจ Issue จากตารางอะไหล่ ลำดับ red-green: `ac-coverage.spec.ts` เห็นล้มข้อเดียวคือ AC-36 ส่วน E2E เขียนและรันพร้อมกัน |

รายการที่ตั๋ว 05, 08, 10, 11 และ 12 บันทึกตรงกันคือ **ไม่ได้เห็นสถานะ red ก่อนเขียนโค้ด** ในบางส่วนของตั๋ว (05: ติดตั้ง dependency ไม่ผ่านเพราะหลาย agent รัน `pnpm install` พร้อมกัน, 08: Playwright รอบแรกขึ้น stack ไม่ได้ ส่วนเทสต์ API เห็น red) แสดงว่าเทสต์ของบางตั๋วไม่เคยพิสูจน์ว่าล้มเมื่อโค้ดยังไม่มี

### แก้ตามรีวิวโค้ด (branch `s04/review-fixes`)

รวมเข้า `s04/integration` ใน [`90ef4f0`](https://github.com/JarYin/RepairFlow/commit/90ef4f0) รายละเอียดอยู่ใน[ตั๋ว 12](../../.scratch/sprint-04-quotation-portal-payment/issues/12-full-workflow-e2e.md#แก้ตามรีวิวโค้ด-branch-s04review-fixes)

- เชิญ Customer ครั้งแรกพร้อมกัน: แก้ด้วยการล็อก Customer มีเทสต์ concurrent ที่เห็นล้มก่อนแก้ ([`226f1fe`](https://github.com/JarYin/RepairFlow/commit/226f1fe))
- `canAnswer` ของ Portal หลัง approve/reject: เปลี่ยนให้อ่านสถานะ Work Order ใหม่หลังตอบ ([`692c047`](https://github.com/JarYin/RepairFlow/commit/692c047)) **ไม่มีเทสต์ที่เห็นความต่าง** เพราะใบ `SENT` ใบเดียวที่เพิ่งถูกตอบทำให้ `canAnswer` เป็น false ไม่ว่าสถานะที่อ่านเป็นอะไร จึงเป็นการแก้ความเสี่ยงแฝง ไม่ใช่บั๊กที่พิสูจน์ได้
- `Idempotency-Key` หลังคำขอที่ได้ 4xx: รีวิวสงสัยว่า key ค้าง ตรวจแล้วไม่ใช่ปัญหา เพราะ key และคำตอบเขียนใน transaction เดียวกับคำขอ error จึง rollback ไปด้วย เพิ่มเทสต์ที่ส่ง key เดิมหลัง 409 ใน `approvals`, `portal` และ `issue` ([`3776a2f`](https://github.com/JarYin/RepairFlow/commit/3776a2f)) ไม่แก้โค้ด
- ชื่อเทสต์ E2E ที่ส่ง key เดิมซ้ำอ้างรหัส AC-06 แล้ว ([`63c6f64`](https://github.com/JarYin/RepairFlow/commit/63c6f64))
- ลบของซ้ำซ้อน: `CHANNEL_TEXT` และตัวเลือกช่องทางรวมที่ `lib/labels.ts`, `canViewOwnQuotations` ใช้ `canUsePortal`, `canInviteCustomers` ย้ายไป `customers.policy.ts`, `eventType` ของ Contact Task เป็น enum ใน contracts, เว็บใช้ type `InvitedUser` จาก contracts ([`ac2116f`](https://github.com/JarYin/RepairFlow/commit/ac2116f)) และเพิ่ม Customer Portal ใน `GLOSSARY.md` ([`e2e977c`](https://github.com/JarYin/RepairFlow/commit/e2e977c))
- ไม่ได้ทำ (ตามที่สั่ง): แยก `work-orders.service.ts`, รวม component Quotation ของ Portal กับของพนักงาน, ย้าย NotificationList และไม่แตะตรรกะสิทธิ์ฝั่งเว็บ

## สิ่งที่จะปรับใน Sprint ถัดไป

- **เปิด PR และ merge ทีละตั๋วจริง ๆ:** บทเรียนนี้อยู่ใน Sprint Log ของ Sprint 3 และ spec ของ Sprint 4 ระบุไว้ แต่ทำตามเพียง 4 ตั๋ว ตั๋วที่เหลือรวมกันที่ branch เดียวอีกครั้ง ผลคือชุดเทสต์ 05–12 ยังไม่เคยผ่าน CI และต้อง deploy พร้อมกัน ถ้าจะรวมไว้ก่อน ต้องบันทึกเหตุผลในตั๋วตอนที่ตัดสินใจ ไม่ใช่ตอนปิด Sprint
- **ตรวจบน production ก่อนวันสุดท้ายของ Sprint:** Sprint 3 ปิดช้า 2 วัน Sprint นี้ผ่านวันจบไปโดยยังไม่ปิด ควรกำหนดวันที่ deploy ตั๋วกลุ่มแรกและเดินตามขั้นตอน AC-36 บน URL จริงไว้กลาง Sprint
- **ให้เจ้าของโปรเจกต์อ่านโค้ด `ready-for-human` เป็นรายตั๋วตอนที่ตั๋วเสร็จ** ไม่รอตอนปิด Sprint และจดวันที่อ่านกับสิ่งที่แก้ในตั๋วเหมือนที่ Sprint 3 ทำ
- **เปิด PR ให้ CI รันชุด integration กับค่า timeout เริ่มต้นก่อนเชื่อผลในเครื่อง** หรือกำหนด timeout ใน `vitest.config.integration.ts` ให้ตรงกับที่รันจริง
- **ตัดสินเรื่อง Next.js advisory และ Playwright เริ่ม API ไม่ขึ้น** ก่อนเริ่มงานใหม่ เพราะสองเรื่องนี้ปรากฏซ้ำจาก Sprint 3 และทำให้ต้องรันซ้ำทุกรอบ
- **ให้เขียนเทสต์ที่เห็น red ก่อน** แม้ `pnpm install` ใน worktree จะช้า (6–9 นาทีตามตั๋ว 10–12) เช่นติดตั้ง dependency ไว้ก่อนเริ่มตั๋ว เพราะตั๋ว 10–12 ไม่ได้เห็น red เพราะ `pnpm install` ที่ช้า และตั๋ว 05 เพราะหลาย agent ติดตั้งพร้อมกัน
- **ปิดตั๋วค้างของ Sprint 1 และถอนโมดูล `spike`** ที่ค้างมาตั้งแต่ Sprint 2

## งานที่ยกไป Sprint 5

ยังไม่ได้ยกอะไรไปโดยการตัดสินใจ เพราะตั๋ว 13 ยังเปิดอยู่ รายการนี้คือสิ่งที่ spec หรือ Comments ของตั๋วระบุว่าไม่ทำใน Sprint 4 กับสิ่งที่ยังไม่มีเจ้าของ

**ต้องเสร็จก่อนนับว่า Sprint 4 จบ (ไม่ใช่งานของ Sprint 5):** merge และ deploy ตั๋ว 05–12, เดิน AC-36 และตรวจการกันข้าม Customer บน URL จริง, เจ้าของอ่านโค้ด `ready-for-human`, ตัดสินเรื่อง Next.js และเรื่องการตัด billing ตามกติกา

**ไป Sprint 5 ตามที่ spec กำหนด:**

- สิทธิ์ของ Expired Shop (ตอบ Quotation ได้) และ Suspended Shop (ใช้ Portal ไม่ได้) ต่อ Quotation และ Portal ตาม AC-05 อยู่ขอบเขต Sprint 5 ตาม [spec](../../.scratch/sprint-04-quotation-portal-payment/spec.md#ที่ยังไม่ทำ) ตั๋ว 10 และ 11 ยังไม่ได้ทำหน้าและสิทธิ์นี้ ส่วน Suspended มี guard เดิมที่ปฏิเสธทุกคนในร้านอยู่แล้ว
- Dashboard และค้น Audit Log (ตาม Roadmap)
- ลบ `idempotency_keys` เก่า (Cron ใน Sprint 6)

**ไม่ได้ทำและไม่มีเจ้าของใน Sprint ใด:**

- การบันทึกการคืนเงิน ระบุเป็นข้อจำกัดใน[Portfolio](../architecture.md#ข้อจำกัดที่ต้องระบุใน-portfolio)แล้ว งานที่ยกเลิกและรับเงินเกินจะแสดงยอดติดลบ คืนเครื่องได้ แต่ระบบไม่เก็บว่าคืนเงินแล้วหรือยัง
- หน้าแก้ข้อมูล Customer: Customer ที่เปิดงานโดยไม่ใส่เบอร์เชิญไม่ได้ และไม่มี route ปิดหรือเปิด User ของ Customer ([ตั๋ว 09](../../.scratch/sprint-04-quotation-portal-payment/issues/09-customer-invite-and-login.md))
- Customer ไม่เห็นเหตุผลที่ยกเลิก ไม่เห็นชื่อพนักงานที่เปลี่ยนสถานะ ถ้าเจ้าของโปรเจกต์ต้องการ ต้องเพิ่มใน API ([ตั๋ว 10](../../.scratch/sprint-04-quotation-portal-payment/issues/10-portal-api.md), [ตั๋ว 11](../../.scratch/sprint-04-quotation-portal-payment/issues/11-portal-web.md))
- ลำดับรายการใน Quotation ไม่ถูกเก็บ (เรียงค่าแรงก่อน Part แล้วตามคำอธิบาย) ต้องเพิ่มคอลัมน์ด้วย migration ถ้าต้องการ ([ตั๋ว 02](../../.scratch/sprint-04-quotation-portal-payment/issues/02-quotations.md))
- Customer Contact Task ที่เปิดไปแล้วไม่ถูกยกเลิกเองและไม่มี Notification ย้อนหลัง ถ้า User ของ Customer เปลี่ยนเป็น `ACTIVE` ภายหลัง ([ตั๋ว 05](../../.scratch/sprint-04-quotation-portal-payment/issues/05-completed-notice-and-contact-task.md))
- เทสต์ที่ยังไม่ได้ทำ: ปิด Task พร้อมกันสองคน (ตั๋ว 05), สองการอนุมัติพร้อมกันต่อ Part ชิ้นสุดท้ายผ่าน Portal (ตั๋ว 10), Quotation ที่หมดอายุใน E2E (ตั๋ว 06 และ 11 ทำผ่าน UI ไม่ได้เพราะวันหมดอายุต้องไม่เป็นอดีต)
- ส่วนที่ตั๋ว 12 บอกว่าไม่ทำตามที่สั่ง: แยก `work-orders.service.ts`, รวม component Quotation ของ Portal กับของพนักงาน, ย้าย NotificationList; และตรรกะสิทธิ์ฝั่งเว็บของตั๋ว 06 และ 07 ที่คิดซ้ำกับ API (ถ้าสิทธิ์ใน API เปลี่ยน ต้องแก้สองที่)
- คืนของและแจ้งอะไหล่เสียยังไม่มี `Idempotency-Key` ตามที่ตั๋ว 09 ของ Sprint 3 เลือก ตั๋ว 07 ระบุว่าเป็นข้อที่ตั๋วนั้นขอให้ทบทวนและยังเปิดอยู่
