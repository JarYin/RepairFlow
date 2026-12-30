# 05: แจ้ง Customer ตอน COMPLETED และ Customer Contact Task

**Blocked by:** 01

**Status:** ready-for-agent

- [x] เปลี่ยนเป็น COMPLETED แล้วเขียนการแจ้ง Customer ใน transaction เดียวกัน: Notification ถ้า Customer มี User ที่ `ACTIVE` หรือ Customer Contact Task ถ้าไม่มี (AC-27, Q6)
- [x] User ของ Customer ที่ยังเป็น `INVITED` หรือ `DISABLED` นับว่าไม่มี User จึงได้ Task
- [x] `work-orders` เรียก `notifications` และ `users` ตามกราฟโมดูล ไม่ query ตารางของโมดูลอื่น
- [x] Owner และ Receptionist ปิด Task โดยบันทึกช่องทางและผู้ติดต่อ Technician อ่านได้อย่างเดียว ปิดซ้ำไม่ได้ (AC-28)
- [x] อ่าน Task ของงาน และกรองรายการ Work Order ที่มี Task เปิดค้าง
- [x] Audit Log ของการปิด Task
- [x] เทสต์: Customer มี User ได้ Notification และไม่เกิด Task, ไม่มี User ได้ Task, การเปลี่ยนเป็น COMPLETED ล้มเหลวกลาง transaction ไม่เกิดทั้งสองอย่าง (ตารางปัญหาข้อ 5)
- [x] เทสต์: สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้
- [x] อัปเดตป้าย Q6 ใน wireframe, ERD และ GLOSSARY
- [x] เพิ่ม route ใน smoke test, merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (20 ธ.ค. 2569): [`completed-notice.integration-spec.ts`](../../../apps/api/test/completed-notice.integration-spec.ts), integration, unit, API e2e, lint, depcruise และ smoke ของ route กับ stack ในเครื่อง ไม่มี migration ใหม่ เจ้าของโปรเจกต์ต้องอ่านโค้ดส่วนที่ตัดสินว่า Customer "มี User" และส่วน transaction ของ COMPLETED

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- การแจ้งอยู่ใน `WorkOrdersService.move` ตอนเปลี่ยนเป็น COMPLETED (ทางเดียวคือ IN_PROGRESS → COMPLETED) เขียนหลัง `inventory.release` และก่อน Audit Log ของการเปลี่ยนสถานะ ตัวตัดสินอยู่ใน `CompletionNotice` ของ `work-orders`: หา Customer จาก Device แล้วถาม `users` ว่ามี User ที่ `ACTIVE` ไหม มี: `notifications.notify` ถึง User นั้นคนเดียว ไม่มี: เปิด Task ผ่าน `ContactTasksService` ของ `notifications` ที่เพิ่มใหม่ งาน CANCELLED ไม่มีการแจ้ง เพราะ AC-27 พูดถึงเฉพาะ COMPLETED
- `users.tables.ts` เพิ่มคอลัมน์ `customerId` (มีอยู่ในฐานตั้งแต่ migration 0001 แต่ Drizzle ยังไม่รู้จัก) และ `UsersService.activeUserIdOfCustomer` ตั๋ว 09 ที่สร้าง User ของ Customer ต้องใช้คอลัมน์นี้เช่นกัน เทสต์ตั๋วนี้จึงสร้าง User ของ Customer ด้วย SQL ตรง ๆ
- Customer ที่มี User `INVITED` หรือ `DISABLED` ได้ Task ถ้าภายหลัง User นั้นเปลี่ยนเป็น `ACTIVE` Task ที่เปิดไปแล้วยังค้าง ไม่ถูกยกเลิกเอง และไม่มี Notification ย้อนหลัง
- ปิด Task และอ่าน Task อยู่ใน `work-orders` ไม่ใช่ `notifications` เพราะ `notifications` เรียกโมดูลอื่นไม่ได้ ทั้งที่การปิดต้องเขียน Audit Log, หาชื่อ User และตรวจว่า Work Order อยู่ในร้านนี้ route คือ `GET .../work-orders/{id}/contact-tasks` และ `POST .../contact-tasks/{taskId}/close` ที่ตอบ 200 ทั้งสองคืน `{ tasks, canClose }` เรียงเก่าก่อน ไม่มี route เปิดหรือแก้ Task และไม่ใช้ `Idempotency-Key` เพราะการปิดใช้ conditional update (`WHERE status = 'OPEN'`)
- ช่องทางที่ปิดได้คือ `PHONE`, `WALK_IN`, `OTHER` (ไม่ใช่ `PORTAL` ตาม `CHECK` ของตาราง) "ผู้ติดต่อ" คือ User ที่กดปิด ไม่ใช่ชื่อที่พิมพ์เอง ตรงกับ wireframe ที่เป็น "Contacted by: Somsri" ปิดซ้ำตอบ 409 `ALREADY_CLOSED` Task ที่ไม่ใช่ของ Work Order นั้นตอบ 404
- สิทธิ์: Owner และ Receptionist ปิดได้ ทุกบทบาทของพนักงานอ่านได้ (Technician ทั้งที่รับมอบหมายและไม่ได้) ตามตารางตัดสินในสเปก ผมจึงเปลี่ยนช่อง `[ไม่ระบุ]` ของส่วน E ใน wireframe เป็นค่านี้และลบแถวออกจากรายการเรื่องที่เอกสารยังไม่ได้กำหนด
- รายการ Work Order: `GET /api/work-orders?openContactTask=true` กรองเฉพาะงานที่มี Task เปิดอยู่ (`false` ไม่กรอง เหมือน `overdue`) และทั้งรายการกับรายละเอียดมี `openContactTask: boolean` ตัวกรองดึง id ของงานที่มี Task ค้างทั้งร้านมาใส่ `IN` ซึ่งพอสำหรับขนาดของ MVP
- เอกสาร: ลบป้าย Q6 ใน wireframe (รายละเอียด, Portal, README), ERD, GLOSSARY และ `architecture.md` Portal ไม่ต้องบันทึกการรับทราบ Notification

จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ:

- dependency-cruiser จับวงจรไฟล์ `completion-notice` ↔ `work-orders.service` ที่เกิดจาก `import type` ของ `WorkOrderRecord` แก้โดยให้ `CompletionNotice` ประกาศ type ที่ต้องใช้เอง
- เทสต์ตั้งใจเขียนก่อนโค้ด แต่ติดตั้ง dependency ในเครื่องไม่ผ่านเพราะมีหลาย agent รัน `pnpm install` พร้อมกัน จึงรันเทสต์ครั้งแรกหลังเขียนโค้ดแล้ว ไม่ได้เห็นสถานะ red ก่อน
- เทสต์ "ล้มกลางทาง" ทำให้ Audit Log ของ `work_order.status_changed` ล้ม (ขั้นสุดท้ายของการเปลี่ยนสถานะ) เพื่อพิสูจน์ว่า Notification และ Task ที่เขียนไปแล้วย้อนกลับด้วย แล้วลองเปลี่ยนซ้ำเพื่อดูว่าไม่มีของค้าง

ยังไม่ได้ทำ: เทสต์ปิด Task พร้อมกันสองคน (ยืนยันแค่ปิดซ้ำตามลำดับ) ความถูกต้องของกรณีนี้พึ่ง conditional update ในคำสั่งเดียว

สำหรับ [ตั๋ว 08](08-web-payment-and-contact.md): ส่วน E ของหน้ารายละเอียดอ่านจาก `GET .../contact-tasks` ได้เลย ถ้า Customer มี User จะได้รายการว่าง หน้าเว็บยังไม่มีส่วนนี้ และ API ยังไม่บอกเวลาที่ส่ง Notification ที่ wireframe วาดไว้ (`Notification sent ...`) ตั๋ว 08 ต้องเพิ่มถ้าต้องการ

Merge ใน [PR #13](https://github.com/JarYin/RepairFlow/pull/13) และ deploy สำเร็จเมื่อ 28 ธ.ค. 2569 ([ผล deploy](https://github.com/JarYin/RepairFlow/actions/runs/52328229059))
