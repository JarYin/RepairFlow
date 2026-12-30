# 07: หน้าจอ Issue คืนของ อะไหล่เสีย และซ่อมต่อ

**Blocked by:** 03

**Status:** ready-for-agent

ส่วน D ของ[รายละเอียด Work Order](../../../docs/wireframes/work-order-detail.md) ใช้ route ที่มีแล้วจาก[ตั๋ว 07 และ 09 ของ Sprint 3](../../sprint-03-parts-and-transactions/issues/) ตั๋วนี้ไม่เพิ่ม API ถ้าต้องเพิ่มให้เปลี่ยนเป็น `ready-for-human`

- [x] ตาราง Part ของงาน: ต้องการ, Reserved, Part Request และ Issued
- [x] เลือกหลายแถวแล้ว Issue ด้วยปุ่มเดียว ส่ง `Idempotency-Key` เดียวกันเมื่อกดซ้ำ (AC-21, AC-22, AC-06)
- [x] คืนของที่ไม่ใช้ (AC-23) และบันทึกอะไหล่เสียพร้อมเหตุผล หมายเหตุ และติ๊กต้องการชิ้นทดแทน (AC-24, AC-25)
- [x] ปุ่ม WAITING_FOR_PARTS → IN_PROGRESS แสดงเมื่อไม่มี Part Request ที่ `QUEUED` (AC-20)
- [x] ปุ่มแสดงเฉพาะ Owner และ Technician ที่รับมอบหมาย ในสถานะที่ API ยอมรับ
- [x] error แสดงข้อความและข้อมูลเดิม ไม่มีผลสำเร็จบางส่วน
- [x] E2E: Technician Issue สองรายการ แจ้งเสียพร้อมขอชิ้นทดแทน และคืนของที่เหลือ
- [x] merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (20 ธ.ค. 2569): [`parts-in-work.spec.ts`](../../../apps/web/e2e/parts-in-work.spec.ts), lint, test, build และ Playwright ยังไม่ได้ merge หรือ deploy ไม่มี API ใหม่และไม่มี migration หน้าเว็บเรียก route ของ [Sprint 3](../../sprint-03-parts-and-transactions/issues/) ตรง ๆ ส่วนใหม่อยู่ใน [`parts-in-work.tsx`](../../../apps/web/src/app/(staff)/work-orders/%5Bid%5D/parts-in-work.tsx) และแตะ `work-order-view.tsx` สองบรรทัด (import กับที่วาง)

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- ตารางรวมต่อ Part: ต้องการ = จองไว้ที่ยังไม่ปล่อยและไม่ถูกคืน + ที่ยังรอในคิว, Reserved = จองไว้ที่ยังไม่ Issue, Part Request = ที่ยังรอในคิว (`QUEUED`), Issued = เบิกแล้วหักที่คืนหรือแจ้งเสียไปแล้ว
- Issue: ติ๊กหลาย Part แก้จำนวนได้ (ค่าเริ่มต้นคือ Reserved ทั้งหมด) แล้วส่งคำขอเดียว Part ที่จองหลายก้อนจะแบ่งไปตาม Reservation ตามลำดับ คีย์ `Idempotency-Key` ผูกกับรายการที่ส่ง กดซ้ำด้วยรายการเดิมส่งคีย์เดิม แก้รายการแล้วได้คีย์ใหม่ สำเร็จแล้วเปลี่ยนคีย์ ถ้าคำตอบหาย หน้าเก็บการเลือกไว้ให้กดซ้ำ (เทสต์ตัดคำตอบหลัง API บันทึกแล้ว)
- คืนของและแจ้งอะไหล่เสียไม่มี `Idempotency-Key` ตามที่ตั๋ว 09 ของ Sprint 3 เลือก (ข้อที่ตั๋วนั้นขอให้ทบทวนก่อนทำหน้าจอ ยังเปิดอยู่) หน้าจึงปิดปุ่มระหว่างส่ง และถ้าคำตอบหายจะโหลดตารางใหม่แทนการให้กดซ้ำ เพราะกดซ้ำอาจนับสองครั้ง สองฟอร์มเลือกเป็นราย Reservation ไม่ใช่ราย Part เพื่อให้หนึ่งคำขอสำเร็จหรือล้มทั้งก้อน Part ที่มีสอง Reservation จึงมีสองตัวเลือก
- ปุ่มและฟอร์มดูจากบทบาทและสถานะ (Owner หรือ Technician ที่รับมอบหมาย, Issue เมื่อ `IN_PROGRESS`, คืนและแจ้งเสียเมื่อ `IN_PROGRESS`, `WAITING_FOR_PARTS` หรือ `CANCELLED`) ไม่ได้ขยาย `allowed` ของ API ซึ่งตั๋วนี้เพิ่ม API ไม่ได้ ถ้าสิทธิ์ใน API เปลี่ยน ต้องแก้ทั้งสองที่ ช่องติ๊กชิ้นทดแทนไม่แสดงเมื่องาน `CANCELLED` เพราะ API ปฏิเสธ
- ปุ่ม WAITING_FOR_PARTS → IN_PROGRESS มีอยู่แล้วในการ์ด "เปลี่ยนสถานะ" ของหน้า (ซ่อนด้วย `waitingForParts` ของ API) ตั๋วนี้จึงไม่เพิ่มปุ่มซ้ำ แค่ให้เทสต์ครอบ AC-20: ยังมีของค้างคิวแล้วไม่มีปุ่ม พอของเข้าคิวครบก็ซ่อมต่อได้
- เทสต์สร้าง Work Order, Quotation และ Approval ผ่าน API ในเบราว์เซอร์ของ Owner เพราะหน้าจอ Quotation เป็นของ[ตั๋ว 06](06-web-quotation.md)

Merge ใน [PR #13](https://github.com/JarYin/RepairFlow/pull/13) และ deploy สำเร็จเมื่อ 28 ธ.ค. 2569 ([ผล deploy](https://github.com/JarYin/RepairFlow/actions/runs/52328229059))
