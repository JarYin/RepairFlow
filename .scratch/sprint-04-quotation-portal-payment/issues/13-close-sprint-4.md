# 13: ปิด Sprint 4 บน production

**Blocked by:** 12

**Status:** needs-triage

- [ ] pipeline deploy สำเร็จ และ smoke test ตรวจ route ของ Sprint 4 ผ่าน
- [ ] บน URL จริง: เดิน Work Order จาก RECEIVED ถึง DELIVERED ครบทุกบทบาทตาม AC-36
- [ ] บน URL จริง: Customer เปิดงานของคนอื่นไม่ได้ และอนุมัติซ้ำหรือใบหมดอายุไม่ได้
- [ ] เจ้าของโปรเจกต์อ่านโค้ดของตั๋ว `ready-for-human` ทุกบรรทัดตาม[กติกาการใช้ AI](../../../docs/roadmap.md#การใช้-ai)
- [x] Sprint Log `docs/sprints/sprint-04.md` จาก Comments ของตั๋ว (รวมจุดที่แก้สิ่งที่ AI เสนอ) และ Roadmap อัปเดต
- [x] ไม่มีป้าย Q1, Q5, Q6 เหลือใน ERD, wireframe และ GLOSSARY
- [ ] งานที่ตัดหรือยกไป Sprint 5 บันทึกพร้อมเหตุผล และถ้า Workflow ยังไม่จบ ตัด billing ตาม[ลำดับการตัด](../../../docs/architecture.md#แผนและลำดับการตัดงาน)

## Comments

ทำส่วนเอกสารแล้ว (28 ธ.ค. 2569) ส่วนที่ต้อง deploy และตรวจบน production ยังไม่ได้ทำ และ**ตั๋วนี้ยังไม่ปิด**

สิ่งที่ทำ:

- เขียน [`docs/sprints/sprint-04.md`](../../../docs/sprints/sprint-04.md) จาก Comments ของตั๋ว 01–12 ตามหัวข้อของ[Sprint Log](../../../docs/roadmap.md#sprint-log) พร้อมตาราง AC จากตั๋ว 12 และรายการจุดที่แก้สิ่งที่ AI เสนอ (รวมการแก้ตามรีวิวโค้ด) บันทึกตรง ๆ ว่าตั๋ว 05–12 ไม่ได้ merge หรือ deploy ไม่มีการเดินบน production เจ้าของโปรเจกต์ยังไม่ได้อ่านโค้ด `ready-for-human` ไม่มีขั้นตอน PR ต่อตั๋วหลังตั๋ว 04 และมี Playwright เริ่ม API ไม่ขึ้น, `pnpm build` ล้มจาก advisory ของ Next.js และ timeout ที่ต้องเพิ่มตอนรันใต้โหลด
- แก้แถว Sprint 4 ใน [Roadmap](../../../docs/roadmap.md#แผน) ให้ตรงสถานะจริง (ยังไม่ปิด) และลิงก์ไป Sprint Log
- เอาป้าย Q1, Q5, Q6 ออกจาก `docs/erd.md` และ `docs/wireframes/` (`customer-portal.md`, `work-order-detail.md`, `README.md`) โดยเก็บคำตัดสินไว้ในเนื้อความ `GLOSSARY.md` ไม่มีป้ายเหลืออยู่แล้วตั้งแต่ตั๋ว 04 และ 05 `docs/prd.md` ไม่ได้แก้ ตารางคำถามและลิงก์ในข้อ AC ของ PRD เป็นบันทึกของคำถามที่ปิดแล้ว ยังชี้ไปที่ตารางนั้น

ที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- ไม่ติ๊กข้อ "งานที่ตัดหรือยกไป Sprint 5" เพราะแม้ Sprint Log บันทึกรายการและเหตุผลแล้ว ไม่มีงานที่ตัดออกจริง และข้อนี้ผูกกับเงื่อนไขว่า Workflow จบหรือไม่ ซึ่งยังตรวจบน production ไม่ได้ ถ้า deploy แล้วเดิน RECEIVED ถึง DELIVERED ไม่ได้ ต้องตัด billing ของ Sprint 5 ตาม[ลำดับการตัด](../../../docs/architecture.md#แผนและลำดับการตัดงาน)และบันทึกใน Sprint Log
- `docs/architecture.md` ยังมีลิงก์ "Q5 ใน PRD" ในหัวข้อ Quotation และ Approval (บรรทัดที่อ้างการปฏิเสธ Quotation เพิ่มเติม) ข้อนี้ของตั๋วนับเฉพาะ ERD, wireframe และ GLOSSARY จึงไม่ได้แก้ และ `docs/erd.md` ยังมีรหัส Q7 และ Q9 ที่ไม่อยู่ในขอบเขตตั๋ว
- Roadmap ไม่มีวันที่ปิดของ Sprint 4 เพราะยังไม่ปิด ต้องอัปเดตแถวนั้นอีกครั้งเมื่อปิด

ยังเหลือสำหรับเจ้าของโปรเจกต์ (ยังไม่ได้ติ๊ก):

- merge ตั๋ว 05–12 เข้า `main` (เปิด PR ให้ CI รัน ชุด integration ของตั๋วเหล่านี้ยังไม่เคยผ่าน CI และ CI ไม่ได้ใส่ `--testTimeout`) แล้ว deploy และให้ smoke test ตรวจ route ใหม่ของตั๋ว 05–12 ผ่าน
- เดิน Work Order จาก RECEIVED ถึง DELIVERED บน URL จริงตาม AC-36 ครบทุกบทบาท และตรวจว่า Customer เปิดงานของคนอื่นไม่ได้ อนุมัติซ้ำหรือใบหมดอายุไม่ได้ (ใบหมดอายุยังไม่เคยถูกทดสอบผ่านหน้าจอ เพราะส่งใบที่วันหมดอายุเป็นอดีตไม่ได้)
- อ่านโค้ดของตั๋ว `ready-for-human` ทุกบรรทัด คือตั๋ว 01, 02, 03, 04, 09 และ 10 (ตั๋ว 09 และ 10 ยังไม่ merge) แล้วจดวันที่อ่านกับสิ่งที่แก้ลงตั๋ว และเพิ่มใน Sprint Log
- ตัดสินเรื่อง Next.js ที่แจ้ง advisory ตอน `pnpm build` ว่าจะอัปเกรดหรือไม่ และดูว่า Playwright เริ่ม API ไม่ขึ้นเกิดใน CI หรือไม่
- ตรวจ Sprint Log ว่าตรงกับที่รู้ และแก้ส่วน "สิ่งที่ไม่เสร็จ" กับ Roadmap หลังตรวจบน production
