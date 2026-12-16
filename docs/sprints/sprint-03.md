# Sprint 3: อะไหล่และ transaction

ตามแผนคือ 30 พ.ย.–13 ธ.ค. 2569 เริ่มทำจริง 8 ธ.ค. ขึ้น production และตรวจรับเมื่อ 15 ธ.ค. 2569

## เป้าหมาย

จัดการอะไหล่ได้ถูกต้องแม้มีคำขอพร้อมกัน จบเมื่อทุกกรณีใน[ตารางความล้มเหลว](../architecture.md#การรับมือความล้มเหลว)เป็น integration test ที่ผ่านกับ Postgres จริง และยอดคงเหลือตรงกับผลรวมของ Stock Movement ([spec](../../.scratch/sprint-03-parts-and-transactions/spec.md))

## สิ่งที่เสร็จ

| งาน | หลักฐาน |
|---|---|
| Schema, รายการ Part, หน้ายอด, `RECEIPT`, Stock Movement และการตรวจยอด | [ตั๋ว 01–02](../../.scratch/sprint-03-parts-and-transactions/issues/) |
| `Idempotency-Key` และโมดูล `notifications` | [ตั๋ว 03–04](../../.scratch/sprint-03-parts-and-transactions/issues/) |
| Reservation, Part Request, การจัดสรรคิว และหน้าคิว | [ตั๋ว 05–06](../../.scratch/sprint-03-parts-and-transactions/issues/) |
| Issue พร้อม retry เมื่อ deadlock, `RELEASE` ตอนยกเลิกและ COMPLETED, คืนของและอะไหล่เสียในงาน | [ตั๋ว 07–09](../../.scratch/sprint-03-parts-and-transactions/issues/) |
| อะไหล่เสียในคลัง ตรวจ ตัดทิ้ง ปรับยอด และส่งผู้ขาย | [ตั๋ว 10–11](../../.scratch/sprint-03-parts-and-transactions/issues/) |
| ทุกแถวของตารางความล้มเหลวเป็น integration test, movement ครบ 12 ชนิดในเรื่องเดียว, คำขอสุ่ม 80 รายการพร้อมกัน | [`failure-table`](../../apps/api/test/failure-table.integration-spec.ts) ([ตั๋ว 12](../../.scratch/sprint-03-parts-and-transactions/issues/12-failure-table.md)) |
| E2E: Owner เพิ่ม Part, รับเข้า, แจ้งเสีย, ตรวจ และเห็นประวัติ | [`parts.spec.ts`](../../apps/web/e2e/parts.spec.ts) |
| ยอดตรงกับผลรวม Stock Movement | `afterEach` ของเทสต์ที่แตะสต็อกทุกไฟล์เรียก [`expectStockToBalance`](../../apps/api/test/support.ts) |
| รัน integration ทั้งชุดซ้ำ 4 รอบไม่ flaky | 20 ไฟล์ 648 เทสต์ผ่านทุกรอบ (รันในเครื่อง 15 ธ.ค.) |
| CI ผ่านก่อน merge | [รันของ PR #8](https://github.com/JarYin/RepairFlow/actions/runs/49578714917) |
| Migrate Neon, deploy และ smoke test ผ่าน | [รันของ Deploy](https://github.com/JarYin/RepairFlow/actions/runs/49579581006) |
| บน https://repairflow-eta.vercel.app: เพิ่ม Part, รับเข้า, ประวัติตรงยอด และอีกร้านมองไม่เห็น | เจ้าของโปรเจกต์ตรวจเมื่อ 15 ธ.ค. 2569 ([ตั๋ว 13](../../.scratch/sprint-03-parts-and-transactions/issues/13-close-sprint-3.md)) |
| เจ้าของโปรเจกต์อ่านโค้ดและเทสต์ของตั๋ว `ready-for-human` ทั้งหมด (01–12) | ยืนยันเมื่อ 15 ธ.ค. 2569 ใน[ตั๋ว](../../.scratch/sprint-03-parts-and-transactions/issues/) |

AC ที่ตรวจรับใน Sprint นี้คือ AC-19 ถึง 25, AC-34 และ AC-06 (เฉพาะ Issue) ส่วน AC-16 พิสูจน์ได้เฉพาะการจองและ Part Request เพราะยังไม่มี Approval

## สิ่งที่ไม่เสร็จ

- **จบช้ากว่าแผน 2 วัน:** กำหนดจบ 13 ธ.ค. แต่ merge และ deploy 15 ธ.ค. โค้ดทุกตั๋วเสร็จและรวมใน branch ตั้งแต่ 9 ธ.ค. ที่ค้างคือเทสต์ตั๋ว 12, การ merge และการตรวจบน production [บทเรียนของ Sprint 2](sprint-02.md#สิ่งที่จะปรับใน-sprint-ถัดไป) คือ deploy ตั้งแต่ต้น Sprint แต่ตั๋ว 01 ถูกปล่อยค้างไว้ที่ข้อ deploy จนถึงวันปิด จึงยังไม่ได้ทำตามนั้น
- **บน production ยังไม่มีทางเกิด Reservation:** Approval อยู่ Sprint 4 จึงตรวจ Reservation, Issue, `RETURN_UNUSED` และอะไหล่เสียในงานได้เฉพาะด้วย integration test ตามที่วางไว้ใน spec
- **ไม่มีหลักฐานใน repo สำหรับการตรวจบน production:** ผลการตรวจ 4 ข้อมาจากคำยืนยันของเจ้าของโปรเจกต์ ส่วน smoke test ของ Deploy ตรวจแค่ health และหน้าล็อกอิน ยังไม่ได้เพิ่ม smoke test ของ `/parts`
- **ตั๋วค้างของ Sprint 1:** 04–10 และ 14 ยังเปิดอยู่ รวมถึงการถอนโมดูล `spike` (ดู[รายการ](../../.scratch/sprint-01-foundation/issues/))
- **ไม่เคยซ้อม Rollback:** README ยังระบุว่าไม่เคยลองจริง ทั้งที่ Sprint นี้เพิ่ม migration ที่ย้อนไม่ได้ 3 ไฟล์ (`0002` ถึง `0004`)

## Bug ที่น่าสนใจ

ไม่ได้บันทึกไว้ระหว่างทาง ที่พอระบุได้จาก git คือ

- **Playwright เริ่ม API ไม่ขึ้นเป็นครั้งคราว** เมื่อรันซ้ำติดกัน (exit 1 ก่อนมี log) รันใหม่แล้วผ่าน ยังไม่ทราบสาเหตุ เจอตอนรัน E2E ในเครื่องวันที่ 15 ธ.ค. ยังไม่ได้ตรวจใน CI
- **เทสต์ของ Release และ RECEIPT แข่งกัน** ต้องขยาย timeout ([`538ea40`](https://github.com/JarYin/RepairFlow/commit/538ea40)) และเทสต์ migration ของ production ต้องใช้ timeout 60 วินาที ([`d970538`](https://github.com/JarYin/RepairFlow/commit/d970538)) น่าจะเพราะชุดเทสต์ช้าพอจะชนเวลาตอนรันพร้อมกัน (ยังไม่ได้พิสูจน์)

## จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ

ไม่ได้บันทึกไว้ใน Sprint นี้ เช่นเดียวกับ Sprint 2 ทั้งที่ตั๋ว 13 ระบุไว้ว่าต้องจดระหว่างทาง ตั๋ว `ready-for-human` ทั้งหมดผ่านการอ่านโดยเจ้าของโปรเจกต์ แต่ไม่มีบันทึกว่าแก้อะไรจากการอ่านนั้น

## สิ่งที่จะปรับใน Sprint ถัดไป

- จดจุดที่แก้สิ่งที่ AI เสนอลงตั๋วทันทีที่เจอ ไม่รอตอนปิด Sprint (ข้อนี้ค้างมาสอง Sprint แล้ว)
- merge ตั๋วที่แตะ production เข้า `main` ทีละตั๋วระหว่าง Sprint ไม่ถือไว้ใน branch เดียวจนจบ (Sprint นี้รวม 11 ตั๋วใน PR เดียว พร้อม migration 3 ไฟล์)
- เพิ่ม smoke test ที่ตรวจว่า route ของ Sprint ใหม่มีอยู่จริงบน production (ตอบ 401 ไม่ใช่ 404) เพราะ 404 ของ `/api/parts` เคยทำให้รู้ว่า deploy ยังไม่มีโค้ด Sprint 3
- Sprint 4 ตามแผนคือ 14–27 ธ.ค. เริ่มช้าไปแล้ว 1 วัน ถ้าไม่ทันให้ตัดงานตาม[ลำดับการตัด](../architecture.md#แผนและลำดับการตัดงาน)
- ปิดตั๋วค้างของ Sprint 1 และถอนโมดูล `spike` ที่ค้างมาตั้งแต่ Sprint 2

## งานที่ยกไป Sprint 4

ไม่มีตั๋วของ Sprint 3 ที่ถูกยกไป (ตั๋ว 11 ที่แผนให้ตัดก่อนทำเสร็จแล้ว) ส่วนที่ spec ระบุว่าอยู่ Sprint 4 อยู่แล้ว: Quotation และ Approval รวมถึง `quotation_item_id` กับ `CHECK` ที่มาของ Reservation, หน้าจอ Issue คืนของและอะไหล่เสียในงาน, Customer Contact Task
