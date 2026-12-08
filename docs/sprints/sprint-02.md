# Sprint 2: ร้าน ผู้ใช้ และ Work Order

ตามแผนคือ 16–29 พ.ย. 2569 ขึ้น production และตรวจรับเมื่อ 8 ธ.ค. 2569

## เป้าหมาย

พนักงานสองร้านใช้งานพร้อมกันบน URL จริงได้โดยเห็นข้อมูลข้ามร้านไม่ได้ มีเทสต์ RLS และเทสต์สิทธิ์แบบ matrix และการเปลี่ยนสถานะที่ผิดกฎถูกปฏิเสธ ([spec](../../.scratch/sprint-02-shops-users-work-orders/spec.md))

## สิ่งที่เสร็จ

| งาน | หลักฐาน |
|---|---|
| Schema พร้อม RLS, Audit Log, สมัครร้าน, auth, พนักงาน, Customer, Device, Work Order, ค้นหา, รูปภาพ และหน้าเว็บ | [ตั๋ว 01–11](../../.scratch/sprint-02-shops-users-work-orders/issues/), [PR #5](https://github.com/JarYin/RepairFlow/pull/5) |
| เทสต์ RLS | [`shop-transaction`](../../apps/api/test/shop-transaction.integration-spec.ts), [`tenancy`](../../apps/api/test/tenancy.integration-spec.ts) |
| เทสต์สิทธิ์แบบ matrix | [`work-orders`](../../apps/api/test/work-orders.integration-spec.ts) |
| เทสต์การเปลี่ยนสถานะ | [`transitions`](../../apps/api/src/work-orders/transitions.spec.ts) |
| CI ผ่านก่อน merge | [รันของ PR #6](https://github.com/JarYin/RepairFlow/actions/runs/47997910717) |
| Migrate, deploy และ smoke test 3 ข้อบน production ผ่าน | [รันของ Deploy](https://github.com/JarYin/RepairFlow/actions/runs/47998366981) |
| สองร้านใช้งานบน https://repairflow-eta.vercel.app และเห็นข้อมูลข้ามร้านไม่ได้ | [ผลตรวจในตั๋ว 12](../../.scratch/sprint-02-shops-users-work-orders/issues/12-close-sprint-2.md) |

อีกสองข้อมาจากคำยืนยันของเจ้าของโปรเจกต์เมื่อ 8 ธ.ค. 2569 ยังไม่มีหลักฐานใน repo: API บน production ต่อด้วย `app_tenant` ผ่าน pooler และ[การทดลอง `SET LOCAL`](../../.scratch/sprint-01-foundation/issues/08-set-local-through-neon-pooler.md) ผ่านบน Neon

## สิ่งที่ไม่เสร็จ

- **การอ่านโค้ดโดยเจ้าของโปรเจกต์:** ตั๋ว [01, 03 และ 04](../../.scratch/sprint-02-shops-users-work-orders/issues/) (RLS, auth, พนักงาน) ยังเป็น `ready-for-human` ยังไม่มีบันทึกว่าอ่านครบตาม[กติกาการใช้ AI](../roadmap.md#การใช้-ai)
- **จบช้ากว่าแผน:** กำหนดจบ 29 พ.ย. แต่ขึ้น production 8 ธ.ค. การ deploy ถูกเลื่อนมาตั้งแต่ Sprint 1 ([ตั๋ว 04](../../.scratch/sprint-01-foundation/issues/04-merge-deploys-to-production.md)) จึงเพิ่งพบปัญหาของ Vercel ตอนท้าย
- **ตัวเลขของการทดลอง `SET LOCAL`:** [ตั๋ว 08 ของ Sprint 1](../../.scratch/sprint-01-foundation/issues/08-set-local-through-neon-pooler.md) ต้องการจำนวนรอบ จำนวนคำขอ และบรรทัด `Role:` ยังไม่ได้บันทึก เพราะตอนปิด Sprint ได้รับแค่คำยืนยันว่าผ่าน ไม่มีผลการรัน
- **โค้ดทดลอง:** โมดูล `spike` ยังอยู่ใน repo (route ตอบ 404 บน production เมื่อ 8 ธ.ค.) การถอนอยู่ใน[ตั๋ว 10](../../.scratch/sprint-01-foundation/issues/10-remove-spike-from-production.md) ซึ่งรอผลของตั๋ว 08 และ 09
- **ตั๋ว Sprint 1:** 04–10 และ 14 ยังไม่ปิด เพราะรอผลบน production หรือรอเจ้าของโปรเจกต์ตรวจ และยังไม่มี Sprint Log ของ Sprint 1
- **ยังไม่ได้ตรวจบน production:** ตัวจำกัดการสมัคร (อ่าน IP จาก header ที่ Vercel ตั้ง) และการอัปโหลดรูปถ่ายขนาดจริงจากมือถือ เพราะการตรวจรับรอบนี้ใช้รูปที่สร้างขึ้นและสมัครไม่ถึงโควตา

## Bug ที่น่าสนใจ

**API ไม่ตอบคำขอใดเลยบน Vercel ทั้งที่ CI ผ่าน:** deploy แรกของ Sprint 2 [ล้มที่ smoke test](https://github.com/JarYin/RepairFlow/actions/runs/47996793403) มีสองสาเหตุ

- `buildCommand` เป็น `nest build` ทำให้ Vercel อัปโหลดเนื้อหา `dist/` โดยไม่พา `node_modules` ไปด้วย จึงล้มด้วย `Cannot find package '@nestjs/core'`
- `await bootstrap()` ระดับบนสุดทำให้ Vercel รอ server จนหมดเวลา

แก้ใน [PR #6](https://github.com/JarYin/RepairFlow/pull/6) และจดไว้ใน [README](../../README.md)

**Blob store ที่ผูกกับโปรเจกต์ไม่ถูกใช้:** โค้ดเช็กแค่ `BLOB_READ_WRITE_TOKEN` แต่การผูก store บน Vercel ใส่ `BLOB_STORE_ID` ให้ แก้ให้รับได้ทั้งสองแบบ (commit `eae0a0b`)

## จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ

ยังไม่ได้บันทึกระหว่าง Sprint เจ้าของโปรเจกต์ต้องเติมเอง

## สิ่งที่จะปรับใน Sprint ถัดไป

- Deploy ขึ้น production ตั้งแต่ต้น Sprint ไม่รอตอนปิด
- บันทึกตัวเลขของการทดลองลงตั๋วทันทีที่รัน
- ปิดตั๋วที่ค้างของ Sprint 1 และถอนโมดูล `spike`
- Sprint 3 ตามแผนคือ 30 พ.ย.–13 ธ.ค. จึงเหลือเวลาไม่กี่วัน ถ้าไม่ทันให้ยกงานไป Sprint ถัดไปตาม[กติกา](../roadmap.md#เมื่อทำไม่ทัน)
