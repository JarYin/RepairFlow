# 08: หน้าจอ Payment, คืนเครื่อง และ Customer Contact Task

**Blocked by:** 04, 05

**Status:** ready-for-agent

ส่วน E และ F ของ[รายละเอียด Work Order](../../../docs/wireframes/work-order-detail.md)

- [x] ส่วน F: ยอด Quotation ที่อนุมัติ, รายการ Payment, Outstanding Balance และยอดที่ร้านต้องคืนเมื่อติดลบ
- [x] ฟอร์ม Payment แสดงเฉพาะ Owner และ Receptionist เมื่อบันทึกได้ ส่ง `Idempotency-Key` เดียวกันเมื่อกดซ้ำ (AC-29, AC-06)
- [x] ปุ่ม DELIVERED แสดงเมื่อ API ยอมให้ และไม่แสดงให้ Technician (AC-31, AC-35)
- [x] ส่วน E: Notification ที่ส่งแล้ว หรือ Task ที่เปิดอยู่พร้อมฟอร์มบันทึกช่องทาง (AC-27, AC-28)
- [x] ตัวกรองงานที่มี Task ค้างในรายการ Work Order (ตัดได้ถ้าไม่ทัน)
- [x] E2E: Receptionist รับเงินสองครั้ง, บันทึกการติดต่อ Customer ที่ไม่มี User และคืนเครื่อง
- [x] merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (20 ธ.ค. 2569): [`payments.spec.ts`](../../../apps/web/e2e/payments.spec.ts) (Playwright 2 เทสต์), `completed-notice.integration-spec.ts` ที่เพิ่มเทสต์เวลาส่ง Notification, `pnpm lint`, `pnpm test`, `pnpm depcruise`, integration ทั้งชุด, `pnpm build` และ `pnpm test:playwright` ทั้งชุด ยังไม่ได้ merge หรือ deploy ไม่มี migration ส่วน F อยู่ใน [`payment-section.tsx`](../../../apps/web/src/app/(staff)/work-orders/[id]/payment-section.tsx) ส่วน E อยู่ใน [`contact-section.tsx`](../../../apps/web/src/app/(staff)/work-orders/[id]/contact-section.tsx) หน้า [`work-order-view.tsx`](../../../apps/web/src/app/(staff)/work-orders/[id]/work-order-view.tsx) แก้เพียง import, สองบรรทัดเรียกส่วนใหม่ก่อน Status History และตัด DELIVERED ออกจากปุ่มเปลี่ยนสถานะทั่วไป (ไปอยู่ในส่วน F ตาม wireframe)

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- API เพิ่มฟิลด์เดียวแบบ additive: `notificationSentAt` (ISO หรือ `null`) ใน `GET` และ `POST .../contact-tasks/{taskId}/close` เป็นเวลาที่ Notification `work_order.completed` ของงานนี้ถูกเขียนครั้งแรก `NotificationsService.firstSentAbout` อ่านค่า และ `CustomerContactService` ใส่ในคำตอบ contract อยู่ใน `notifications.ts` ของ `@repairflow/contracts` เทสต์อยู่ใน `completed-notice.integration-spec.ts` (Customer ที่มี User ได้เวลาตรงกับแถวใน `notifications` ส่วน Customer ที่ไม่มี User ได้ `null`)
- ส่วน E แสดงเมื่อมี Notification ที่ส่งแล้วหรือมี Task เท่านั้น งานที่ยังไม่ COMPLETED จึงไม่มีส่วนนี้ ส่วน F แสดงเมื่อมียอดที่อนุมัติ มี Payment ฟอร์มรับเงินได้ หรือคืนเครื่องได้ ตัวตัดสินทั้งหมดมาจาก API (`canRecordPayment`, `canClose`, `allowed.statuses`) หน้าเว็บไม่คิดสิทธิ์เอง Technician เห็นทั้งสองส่วนแบบอ่านอย่างเดียว
- `Idempotency-Key` ของ Payment สร้างหนึ่งค่าต่อ (จำนวนเงิน, วิธีรับเงิน) และใช้ซ้ำจนกว่าจะสำเร็จ จึงกดซ้ำหรือลองใหม่หลังคำตอบหายระหว่างทางได้ผลเดิม ส่วนจำนวนหรือวิธีที่ต่างกันเป็น Payment ใหม่ เทสต์ตัดคำขอแรกทิ้งแล้วตรวจว่าครั้งที่สองส่งค่าเดียวกันและมี Payment เดียว ยอดติดลบแสดงเป็น "ร้านต้องคืนเงินให้ Customer" และมียอดที่คิดจริงแยกเมื่อต่างจากยอดที่อนุมัติ
- ปิด Task ไม่ใช้ `Idempotency-Key` ตามตั๋ว 05 กดซ้ำได้ 409 `ALREADY_CLOSED` ซึ่งหน้าแสดงเป็นข้อความแล้วโหลดใหม่
- ตัวกรอง: กล่อง "เฉพาะงานที่ยังไม่ได้ติดต่อ Customer" ในรายการ Work Order ส่ง `openContactTask=true` และแถวที่มี Task ค้างมีป้าย "รอติดต่อ" ข้างชื่อ Customer
- เทสต์ยอดติดลบใช้ `route.fulfill` แทนคำตอบของ `GET .../payments` เพราะการไปถึงสถานะนั้นผ่านหน้าเว็บต้องรอส่วน Part ของตั๋ว 07 (Issue แล้วยกเลิกงาน) ตรรกะยอดติดลบทดสอบด้วย integration ของตั๋ว 04 แล้ว

เทสต์ E2E ตั้งใจเขียนก่อนโค้ด แต่รอบแรกที่รันขึ้น stack ไม่ได้ (webServer ของ API ล้มตั้งแต่เริ่ม ไม่ทราบสาเหตุ รันซ้ำแล้วผ่าน) จึงไม่ได้เห็นสถานะ red ของ Playwright ก่อนเขียนส่วนหน้าจอ ส่วนเทสต์ API เห็น red ก่อนเขียนโค้ด

Merge ใน [PR #13](https://github.com/JarYin/RepairFlow/pull/13) และ deploy สำเร็จเมื่อ 28 ธ.ค. 2569 ([ผล deploy](https://github.com/JarYin/RepairFlow/actions/runs/52328229059))
