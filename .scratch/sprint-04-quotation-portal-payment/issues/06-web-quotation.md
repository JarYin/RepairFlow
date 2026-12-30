# 06: หน้าจอ Quotation และการบันทึกแทน

**Blocked by:** 03

**Status:** ready-for-agent

ส่วน C ของ[รายละเอียด Work Order](../../../docs/wireframes/work-order-detail.md)

- [x] รายการ Quotation ทุกฉบับพร้อมสถานะ ยอด วันหมดอายุ รายการ และประวัติการตัดสินใจ
- [x] ฟอร์มออก Quotation: ค่าแรง, เลือก Part พร้อมจำนวนและราคาที่แก้ได้, เพิ่มแถว, วันหมดอายุ แสดงเฉพาะ Owner และ Receptionist ในสถานะที่ส่งได้
- [x] ฉบับที่ส่งแล้วไม่มีปุ่มแก้ และ Superseded หรือหมดอายุแล้วไม่มีปุ่มตอบ (AC-12, AC-17)
- [x] บันทึกคำตอบแทน Customer พร้อมช่องทาง ส่ง `Idempotency-Key` เดียวกันเมื่อกดซ้ำ (AC-13, AC-06)
- [x] error ของ Approval แสดงข้อความตามสาเหตุ และหน้ากลับมาแสดงข้อมูลเดิม (AC-14, AC-17)
- [x] หลัง Approval หน้าแสดงสถานะใหม่และยอด Reserved หรือ Part Request (AC-15, AC-16)
- [x] E2E: Receptionist ส่ง Quotation, บันทึกแทนว่าอนุมัติ และงานเป็น IN_PROGRESS
- [x] merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (20 ธ.ค. 2569): [`quotations.spec.ts`](../../../apps/web/e2e/quotations.spec.ts) (Playwright 2 เทสต์), `pnpm lint`, `pnpm test`, `pnpm build` และ `pnpm test:playwright` ทั้งชุด ยังไม่ได้ merge หรือ deploy ไม่มีการเปลี่ยน API, contract หรือ migration ส่วน C อยู่ใน [`quotation-section.tsx`](../../../apps/web/src/app/(staff)/work-orders/[id]/quotation-section.tsx) และ [`quotation-form.tsx`](../../../apps/web/src/app/(staff)/work-orders/[id]/quotation-form.tsx) หน้า [`work-order-view.tsx`](../../../apps/web/src/app/(staff)/work-orders/[id]/work-order-view.tsx) แก้เพียง import และบรรทัดเรียก `<QuotationSection>` หนึ่งบรรทัดเพื่อให้ตั๋ว 07 และ 08 merge ง่าย

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- `allowed` ของ Work Order ไม่มีสิทธิ์ของ Quotation และสเปกห้ามเพิ่ม API จึงให้หน้าเว็บคิดเองจากบทบาท (Owner, Receptionist) กับสถานะงาน: ปุ่มออก Quotation ใน DIAGNOSING, IN_PROGRESS และ WAITING_FOR_APPROVAL (ปุ่มเปลี่ยนเป็น "ออก Quotation ฉบับใหม่") ส่วนฟอร์มตอบแทนแสดงเมื่อใบเป็น `SENT` ยังไม่หมดอายุ และงานอยู่ WAITING_FOR_APPROVAL ซึ่งตรงกับกรณีที่ API ตอบ `NOT_WAITING_FOR_APPROVAL` ของงานที่ยกเลิกแต่ใบยัง `SENT` API ยังตรวจทุกคำขอ
- ค่าแรงเป็นช่องเดียว (บาท) ส่งเป็นรายการ `LABOR` คำอธิบาย "ค่าแรง" จำนวน 1 ถ้าเว้นว่างก็ไม่มีรายการค่าแรง รายการ Part เลือกจาก `GET /api/parts` ราคาเริ่มจากราคาของ Part และแก้ได้ แถวที่ไม่เลือก Part ถูกข้าม
- `Idempotency-Key` ของ Approval สร้างหนึ่งค่าต่อ (ใบ, ช่องทาง) และใช้ซ้ำจนกว่าจะสำเร็จ กดซ้ำหรือลองใหม่หลังคำตอบหายระหว่างทางจึงส่งค่าเดิม เทสต์ตัดคำขอแรกทิ้งแล้วตรวจว่าครั้งที่สองส่งค่าเดียวกัน ส่วนการปฏิเสธไม่ส่ง key ตามสเปก
- เมื่อ Approval หรือการปฏิเสธล้มเหลว หน้าแสดงข้อความของ API (ตอบแล้ว หมดอายุ ถูกแทนแล้ว ฯลฯ) แล้วโหลดรายการ Quotation และ Work Order ใหม่ ไม่ได้ใช้ข้อมูลที่ค้างอยู่ในหน้า
- ยอด Reserved และ Part Request หลัง Approval อ่านจาก `GET .../parts` ของตั๋ว Sprint 3 และรวมตามชิ้น Part ไม่ใช่ตามรายการในใบ เพราะ contract ไม่บอกว่า Reservation ชี้รายการไหน Reserved คือจำนวนที่ยังถือไว้ (หัก Issue และที่ปล่อย) Part Request นับเฉพาะที่ยังรอคิว ชิ้นทดแทนของ Part เดียวกันจึงรวมอยู่ในตัวเลขเดียวกัน ตั๋ว 07 ทำตารางละเอียดของส่วน D
- Technician ทุกคนเห็นรายการ Quotation แต่ไม่เห็นฟอร์มและปุ่มตอบ

ยังไม่ได้ทดสอบบนหน้าเว็บ: ใบที่หมดอายุ (ต้องรอข้ามวัน และ API ไม่ให้ส่งวันที่ผ่านมาแล้ว) ครอบคลุมด้วยเทสต์ API ของตั๋ว 03 และเงื่อนไขซ่อนปุ่มใน `quotation-section.tsx` เท่านั้น

Merge ใน [PR #13](https://github.com/JarYin/RepairFlow/pull/13) และ deploy สำเร็จเมื่อ 28 ธ.ค. 2569 ([ผล deploy](https://github.com/JarYin/RepairFlow/actions/runs/52328229059))
