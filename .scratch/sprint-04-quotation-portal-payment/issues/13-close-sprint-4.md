# 13: ปิด Sprint 4 บน production

**Blocked by:** 12

**Status:** needs-triage

- [x] pipeline deploy สำเร็จ และ smoke test ตรวจ route ของ Sprint 4 ผ่าน
- [x] บน URL จริง: เดิน Work Order จาก RECEIVED ถึง DELIVERED ครบทุกบทบาทตาม AC-36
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

28 ธ.ค. 2569: PR #13 merge และ deploy สำเร็จ smoke test ผ่าน 21 ข้อ รวม route ของตั๋ว 05–12 ([ผล deploy](https://github.com/JarYin/RepairFlow/actions/runs/52328229059)) เจ้าของโปรเจกต์ยืนยันว่าอ่านโค้ดตั๋ว 09 และ 10 แล้ว ส่วนตั๋ว 01–04 ยังไม่มีบันทึก ยังเหลือเดิน AC-36 และตรวจการกันข้าม Customer บน URL จริง ภายใน 3 ม.ค. 2570 ไม่อย่างนั้นตัด billing ของ Sprint 5

### เดิน AC-36 บน production (28–29 ธ.ค. 2569)

**AC-36 ผ่าน** บน `https://repairflow-eta.vercel.app` (commit `fded595`) ร้านทดลอง `trial-ac36` งาน WO-1 ซึ่งยังค้างอยู่ใน production Claude กดหน้าจอในแผง Browser ส่วนรหัสผ่านทุกครั้งเจ้าของโปรเจกต์กรอกเอง

| ขั้นตอน | บทบาทที่ทำ | ผล |
|---|---|---|
| เพิ่ม Part, `RECEIPT` 5 ชิ้น, เชิญพนักงาน | Owner | ได้ |
| เปิดงาน มอบหมาย Technician | Receptionist | ได้ `RECEIVED` |
| เริ่มตรวจ | Technician ที่รับมอบหมาย | ได้ `DIAGNOSING` |
| ส่ง Quotation 3,300.00 บาท | Receptionist | ได้ `WAITING_FOR_APPROVAL` เอง |
| อนุมัติใน Customer Portal | Customer | ได้ `IN_PROGRESS` และจอง Part 1 ชิ้น |
| Issue Part แล้วทำซ่อมเสร็จ | Technician | ได้ `COMPLETED` |
| รับ Payment 1,000.00 (เงินสด) และ 2,300.00 (โอน) | Receptionist | ยอด 2,300.01 ถูกปฏิเสธ และไม่มีปุ่มคืนเครื่องจนยอดค้างเป็น 0.00 |
| คืนเครื่อง | Receptionist | ได้ `DELIVERED` ไม่เหลือปุ่มเปลี่ยนสถานะหรือรับเงิน |

ตรวจการกันบน URL จริง:

- **ข้าม Customer:** Customer คนแรกเปิด WO-2 ของคนที่สองได้ 404 ทั้งรายละเอียดและ Quotation เรียก `/api/work-orders` ได้ 403
- **อนุมัติซ้ำ:** กดอนุมัติจากแท็บที่เปิดค้างไว้ได้ 409 "Quotation นี้ได้รับคำตอบไปแล้ว"
- **ใบหมดอายุ: ยังไม่ได้ตรวจ** จึงยังไม่ติ๊กข้อที่สอง WO-2 มี Quotation v2 (600.00 บาท) ที่หมดอายุสิ้นวันที่ 29 ธ.ค. 2569 ตั้งแต่ 30 ธ.ค. ให้ลองอนุมัติ ลิงก์เชิญของ Customer คนที่สองหมดอายุราว 31 ธ.ค. ถ้าหมดแล้ว Owner หรือ Receptionist ออกใหม่ได้

ที่ไม่ได้เดิน: หน้า Portal และ Notification ฝั่ง Customer หลังงานเสร็จ (หน้าของพนักงานแสดงว่าส่ง Notification แล้ว และไม่มี Task ให้ติดต่อ)

ที่เจอระหว่างเดิน: หลัง Issue กล่อง "อะไหล่ของงานนี้" ในส่วน Quotation ยังแสดง Reserved 1 จนโหลดหน้าใหม่ ขณะที่ตาราง Parts ของงานแสดง Reserved 0 ข้อมูลที่เก็บถูกต้อง เป็นการแสดงผลค้าง ยังไม่ได้แก้
