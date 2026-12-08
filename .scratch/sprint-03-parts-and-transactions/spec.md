# Sprint 3: อะไหล่และ transaction

Status: ready-for-agent

ช่วงเวลา: 30 พ.ย.–13 ธ.ค. 2569 ตาม Roadmap เริ่มจริง 8 ธ.ค. 2569

## เป้าหมาย

จัดการอะไหล่ได้ถูกต้องแม้มีคำขอพร้อมกัน จบเมื่อทุกกรณีใน[ตารางความล้มเหลว](../../docs/architecture.md#การรับมือความล้มเหลว)เป็น integration test ที่ผ่านกับ Postgres จริง และยอดคงเหลือตรงกับผลรวมของ Stock Movement

ขอบเขตตาม [Roadmap](../../docs/roadmap.md#sprint-3-อะไหล่และ-transaction) กฎตาม [architecture.md](../../docs/architecture.md#inventory), [ADR-0002](../../docs/adr/0002-synchronous-module-calls-with-shared-transaction.md), [ADR-0005](../../docs/adr/0005-stock-buckets-reservation-and-conditional-update.md) และ [ERD](../../docs/erd.md#inventory) AC ที่ตรวจรับได้ใน Sprint นี้คือ AC-19 ถึง 25, AC-34 และ AC-06 (เฉพาะ Issue) ส่วน AC-16 พิสูจน์ได้เฉพาะการจองและ Part Request โดยยังไม่มี Approval

## สิ่งที่ใช้ได้บน URL จริง

Approval มาใน Sprint 4 ดังนั้นบน production ยังไม่มีทางเกิด Reservation

| ส่วน | บน URL จริง | พิสูจน์ด้วย |
|---|---|---|
| รายการ Part, ยอด, `RECEIPT`, ประวัติ Stock Movement | ใช้ได้ | integration และ E2E |
| อะไหล่เสียในคลัง, ตรวจ, ตัดทิ้ง, ปรับยอด, ส่งผู้ขาย | ใช้ได้ | integration และ E2E |
| Notification และคิว Part Request | หน้ามีแต่ว่าง | integration |
| Reservation, Issue, `RETURN_UNUSED`, อะไหล่เสียในงาน | ยังไม่มีหน้าจอ (Sprint 4) | integration |

## การตัดสินใจของเจ้าของโปรเจกต์ (8 ธ.ค. 2569)

| คำถาม | คำตอบ |
|---|---|
| Q7 ของไม่พอ | จองเท่าที่มี ส่วนที่ขาดเข้าคิว Part Request |
| Q4 ของครบแล้ว | Owner หรือ Technician ที่รับมอบหมายกดเปลี่ยนเป็น IN_PROGRESS เอง กดได้เมื่องานไม่มี Part Request ที่ `QUEUED` |
| Q9 ยกเลิกงาน | `RELEASE` ยอดที่ยังไม่เบิก และเปลี่ยน Part Request ที่ค้างเป็น `CANCELLED` ใน transaction เดียวกัน |
| Q9 COMPLETED | ทำแบบเดียวกับการยกเลิก |

## การตัดสินใจที่เอกสารต้นทางยังไม่ได้กำหนด

เจ้าของโปรเจกต์ควรทบทวนรายการนี้ ถ้าไม่เห็นด้วยให้แก้ที่นี่และแก้ตั๋วที่เกี่ยวข้อง

| เรื่อง | ที่เลือก | เหตุผล |
|---|---|---|
| ยอด Available เพิ่มทางอื่นที่ไม่ใช่ `RECEIPT` | ทุก movement ที่เพิ่ม Available จัดสรรให้คิวใน transaction เดียวกัน | ไม่อย่างนั้นการจองใหม่จะแซงคิวได้ |
| หัวคิวต้องการมากกว่าของที่เข้า | ให้หัวคิวเท่าที่มีก่อน ไม่ข้ามไปคิวถัดไป | ตาม Q7 และลำดับก่อนหลัง |
| ลำดับคิว | แยกต่อ Part และ Owner เลื่อนขึ้นลงทีละขั้น | ของคนละ Part ไม่ได้แย่งกัน |
| route ของ Issue, คืน และของเสียในงาน | อยู่ใน `work-orders` (`/work-orders/:id/parts/...`) | ต้องรู้สถานะและผู้รับมอบหมาย แต่ `inventory` เรียก `work-orders` ไม่ได้ |
| ผู้รับ Notification เมื่อจัดสรรจากคิว | Technician ที่รับมอบหมาย ถ้าไม่มีให้ Owner ที่ใช้งานอยู่ทุกคน | คนที่ต้องกดซ่อมต่อ (Q4) |
| `inventory` รู้ผู้รับได้อย่างไร | `inventory` ประกาศ port และ `work-orders` เป็นผู้ implement | วิธีเดียวกับ Outstanding Balance ใน [architecture.md](../../docs/architecture.md#โมดูล) |
| Issue ได้สถานะใด | `IN_PROGRESS` เท่านั้น | ตาม [wireframe](../../docs/wireframes/work-order-detail.md#สถานะกับปุ่มที่แสดง) |
| คืนของและของเสียในงานได้สถานะใด | `IN_PROGRESS`, `WAITING_FOR_PARTS`, `CANCELLED` | งานที่ยกเลิกต้องคืนของที่เบิกไปแล้วได้ |
| ผู้สั่ง `RESERVE` ของชิ้นทดแทน | คนที่บันทึกของเสีย โดยติ๊ก "ต้องการชิ้นทดแทน" ทำใน transaction เดียวกัน | AC-24 ไม่ต้องขอ Approval ใหม่ |
| ต้นทุนบน movement | `RECEIPT` กรอกต้นทุนและเขียนทับ `parts.unit_cost_satang`, `ISSUE` ใช้ค่านั้น, ของเสียจากงานใช้ต้นทุนของ `ISSUE` ล่าสุดของ Reservation นั้น | ไม่ทำต้นทุนเฉลี่ยใน MVP |
| คิวและประวัติของบทบาทอื่น | Owner เท่านั้น และต้นทุนแสดงเฉพาะ Owner | ตารางสิทธิ์ให้บทบาทอื่นแค่ดูยอด |
| แก้และลบ Part | แก้ชื่อกับราคาได้ ลบไม่ได้ ชื่อไม่ซ้ำในร้านโดยไม่สนตัวพิมพ์ | Stock Movement อ้างถึง Part ตลอด |
| `Idempotency-Key` ใช้กับ | Issue และ `RECEIPT` โดย header เป็นค่าบังคับ | `RECEIPT` ที่ส่งซ้ำทำให้ยอดเกินของจริง |
| key เดิมแต่เนื้อหาต่าง | ปฏิเสธด้วย 422 | กันการได้ผลของคำขออื่น |
| เจ้าของ `idempotency_keys` | โมดูล `database` | อยู่ล่างสุด ทุกโมดูลเรียกได้ |
| retry เมื่อ `40P01` | ทั้ง transaction ไม่เกิน 3 ครั้ง เฉพาะ route ที่เปิดไว้ | route อัปโหลดรูปมีผลนอกฐานข้อมูล รันซ้ำไม่ได้ |

## ลำดับการล็อก

ทุกการเปลี่ยนสต็อกล็อกตามลำดับนี้เพื่อลด deadlock: Idempotency key → Work Order → `stock_levels` เรียงตาม `part_id` → `reservations` → `part_requests`

## ตั๋ว

| ตั๋ว | เรื่อง | Blocked by | Status |
|---|---|---|---|
| [01](issues/01-parts-and-schema.md) | Schema, รายการ Part และหน้ายอด | - | `ready-for-human` |
| [02](issues/02-receipt-and-movements.md) | `RECEIPT`, Stock Movement และการตรวจยอด | 01 | `ready-for-human` |
| [03](issues/03-idempotency-key.md) | `Idempotency-Key` | 02 | `ready-for-human` |
| [04](issues/04-notifications.md) | โมดูล `notifications` | 01 | `ready-for-human` |
| [05](issues/05-reservation-and-queue.md) | Reservation, Part Request และการจัดสรรคิว | 02, 04 | `ready-for-human` |
| [06](issues/06-queue-screen.md) | หน้าคิวและการจัดลำดับ | 05 | `ready-for-agent` |
| [07](issues/07-issue.md) | Issue และการจัดการ deadlock | 03, 05 | `ready-for-human` |
| [08](issues/08-release-on-cancel-and-complete.md) | ยกเลิก, COMPLETED และซ่อมต่อ | 05 | `ready-for-human` |
| [09](issues/09-return-and-defective-in-work.md) | คืนของ อะไหล่เสียในงาน และชิ้นทดแทน | 07 | `ready-for-human` |
| [10](issues/10-stock-actions.md) | อะไหล่เสียในคลัง ตรวจ ตัดทิ้ง และปรับยอด | 05 | `ready-for-human` |
| [11](issues/11-vendor.md) | `VENDOR_SEND` และ `VENDOR_RESOLVE` | 10 | `ready-for-human` |
| [12](issues/12-failure-table.md) | เทสต์ตารางความล้มเหลวและยอดครบทุกชนิด | 07, 08, 09, 10 | `ready-for-human` |
| [13](issues/13-close-sprint-3.md) | ปิด Sprint 3 บน production | 06, 12 | `ready-for-human` |

## เวลาและการตัดงาน

เหลือเวลาถึง 13 ธ.ค. และ[กติกา](../../docs/roadmap.md#เมื่อทำไม่ทัน)ห้ามขยายวันจบ

- **ทำก่อน:** 01 → 02 → 03 → 04 → 05 → 07 → 08 เพราะเป็นเงื่อนไขจบ Sprint และ Sprint 4 ต้องใช้การจอง
- **Deploy:** merge ตั๋ว 01 ขึ้น production ก่อนเริ่มตั๋วอื่น ตามบทเรียนของ [Sprint 2](../../docs/sprints/sprint-02.md#สิ่งที่จะปรับใน-sprint-ถัดไป)
- **ยกไป Sprint ถัดไปก่อนถ้าไม่ทัน:** 11 (At Vendor อยู่ใน[ลำดับการตัด](../../docs/architecture.md#แผนและลำดับการตัดงาน)) ตามด้วย 06

## ที่ยังไม่ทำ

- Quotation, Approval และการเชื่อม `quotation_item_id` กับ `CHECK` ที่มาของ Reservation (Sprint 4)
- หน้าจอ Issue, คืนของ และอะไหล่เสียในงาน (Sprint 4)
- Customer Contact Task และการแจ้ง Customer (Sprint 4)
- รายงานต้นทุนความเสียหาย (Sprint 5)
- ลบ `idempotency_keys` เก่า (Cron ใน Sprint 6)

## งานค้างจาก Sprint ก่อน

[ตั๋ว 04–10 และ 14 ของ Sprint 1](../sprint-01-foundation/issues/) ยังเปิดอยู่ รวมถึงการถอนโมดูล `spike` ไม่นับเป็นตั๋วของ Sprint นี้
