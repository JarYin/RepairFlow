# 01: โมดูล reports และตัวเลขของ Dashboard

**Blocked by:** [Sprint 4 PR #13](https://github.com/JarYin/RepairFlow/pull/13)

**Status:** ready-for-agent

Owner เรียก API เดียวแล้วได้ตัวเลขทุกตัวของ [Dashboard](../../../docs/wireframes/dashboard.md) ตาม[นิยามในรายงาน](../../../docs/architecture.md#รายงาน)และ[การตัดสินใจใน spec](../spec.md#รายงานและ-audit-log)

- [x] โมดูล `reports` อ่านอย่างเดียว อ่านตารางของโมดูลอื่นได้โดยตรง ไม่มีโมดูลใดเรียก `reports` และผ่าน dependency-cruiser
- [x] `GET /api/reports/dashboard` เฉพาะ Owner บทบาทอื่นได้ 403 พร้อม contract ใน `packages/contracts`
- [x] รับช่วงเป็นเดือนนี้ (ค่าเริ่มต้น), เดือนก่อน หรือ `from` กับ `to` คืนวันที่ที่ใช้จริงและ timezone ของ Shop ช่วงที่ `from` หลัง `to` ได้ 400
- [x] งานตามสถานะครบ 8 สถานะ รวมสถานะที่เป็น 0
- [x] งานเกินกำหนดใช้เงื่อนไขเดียวกับตัวกรอง `overdue` ของรายการ Work Order
- [x] งานที่ยังไม่ DELIVERED ต่อ Technician รวมแถวของงานที่ยังไม่มอบหมาย และ Technician ที่ถูกปิดบัญชีแต่ยังมีงานค้าง
- [x] ระยะเวลาซ่อมเฉลี่ยจาก `status_history` ตั้งแต่ RECEIVED ถึง COMPLETED ของงานที่ COMPLETED ในช่วง คืน null เมื่อไม่มีงาน
- [x] รายได้จาก `payments.received_at` และต้นทุนความเสียหายจาก `stock_movements` ในช่วง เป็นจำนวนเต็มหน่วยสตางค์
- [x] migration เพิ่ม index `payments (shop_id, received_at)` เพราะตอนนี้มีแค่ index ตาม Work Order
- [x] เทสต์: seed ข้อมูลที่รู้คำตอบ แล้วเทียบทุกตัวเลขกับค่าที่เขียนไว้ในเทสต์ ไม่คำนวณซ้ำด้วย query เดียวกัน
- [x] เทสต์: Payment และงานที่ COMPLETED ก่อนและหลังเที่ยงคืนของร้านหนึ่งวินาทีอยู่คนละเดือน โดยใช้ร้านที่ timezone ไม่ใช่ UTC
- [x] เทสต์: งาน CANCELLED ไม่อยู่ในระยะเวลาซ่อมเฉลี่ย และ Store Damage กับ DOA ไม่อยู่ในต้นทุนความเสียหาย
- [x] เทสต์: สิทธิ์แบบ matrix และตัวเลขไม่รวมข้อมูลของอีกร้าน
- [x] เพิ่ม route ใน smoke test
- [ ] merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (31 ธ.ค. 2569): [`reports.integration-spec.ts`](../../../apps/api/test/reports.integration-spec.ts) (25 เทสต์), กฎ `no-calls-into-reports` ใน [`module-graph.spec.ts`](../../../apps/api/test/module-graph.spec.ts), integration ทั้งชุด (900), unit, API e2e (34), lint, depcruise และ build เครื่องที่รันเทสต์ CPU เต็ม 100% integration ทั้งชุดจึงล้ม 8 ข้อเพราะ timeout 5 วินาที รันซ้ำด้วย `--testTimeout=60000 --hookTimeout=60000` ผ่านครบ ส่วน API e2e ล้ม 1 ข้อด้วยเหตุเดียวกัน ผ่านครบเมื่อรันทีละไฟล์ (`--no-file-parallelism`) ยังไม่ได้ merge หรือ deploy

สิ่งที่สร้าง:

- โมดูล `reports` (`apps/api/src/reports`) และ `GET /api/reports/dashboard` contract อยู่ใน `packages/contracts/src/reports.ts` และ OpenAPI
- query: `range=THIS_MONTH|LAST_MONTH` หรือ `from` กับ `to` (รวมทั้งสองวัน) ไม่ส่งอะไรคือเดือนนี้ ส่งครึ่งเดียว, ส่ง `range` พร้อมวันที่ หรือ `from` หลัง `to` ได้ 400 `VALIDATION`
- response: `{ from, to, timezone, workOrdersByStatus, overdue, openByTechnician: [{ technician: { id, displayName } | null, open }], averageRepairSeconds, revenueSatang, repairDamageCostSatang }`
- migration `0006_payments_received_at_index`
- เงื่อนไขที่ [ตั๋ว 02](02-source-rows.md) ต้องใช้ร่วม: `reports/report-conditions.ts` (รายได้, ความเสียหาย, งานที่ COMPLETED ในช่วง), `work-orders/conditions.ts` (`isOverdue`, `isOpen`) และ `shop-time.ts` (ช่วงวันตาม timezone) สองไฟล์หลังอยู่นอก `reports` เพราะโมดูลอื่นเรียก `reports` ไม่ได้

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- "เดือนนี้" คือทั้งเดือนตามปฏิทินของร้าน (`to` เป็นวันสิ้นเดือน ไม่ใช่วันนี้)
- `openByTechnician` มีเฉพาะคนที่มีงานค้าง รวมแถวยังไม่มอบหมาย (`technician: null`) ซึ่งไม่มีแถวถ้าเป็น 0 เรียงตามชื่อ แถวยังไม่มอบหมายอยู่ท้าย ไม่ได้บอกว่า Technician คนใดถูกปิดบัญชี
- ระยะเวลาซ่อมเฉลี่ยเป็นวินาที ปัดเป็นจำนวนเต็ม หน้าเว็บแปลงเป็นวันเอง
- `no-calls-into-reports` เป็นกฎใหม่ของ dependency-cruiser เพื่อบังคับว่าไม่มีโมดูลใดเรียก `reports`

การเห็น red: เขียนเทสต์ก่อนโค้ด รันแล้วล้ม 23 จาก 24 ข้อ (route ตอบ 404 และไม่มี index) ข้อที่ผ่านคือข้อที่เช็กตัวกรอง `overdue` ของรายการ Work Order ซึ่งมีอยู่แล้ว เทสต์ของกฎ dependency-cruiser ล้มก่อนเพิ่มกฎ ข้อ `from=0000-01-01` เพิ่มหลังรอบ red ก่อนเขียนโค้ด เพราะส่วนใหญ่ล้มเพราะ 404 อย่างเดียว จึงทำโค้ดให้ผิดทีละอย่างแล้วคืน: สิ้นวันเป็น +24 ชั่วโมง (ล้ม 1), นับวันแบบ UTC (ล้ม 4), ไม่กรอง `REPAIR_DAMAGE` (ล้ม 2), ไม่กรองเฉพาะ COMPLETED (ล้ม 3)

จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ:

- ตอนแรกจะคิดสิ้นช่วงตามแบบตัวกรอง `to` ของรายการ Work Order (ต้นวัน + 1 day) ซึ่งตัดชั่วโมงสุดท้ายของวันที่มี 25 ชั่วโมง (ปิด daylight saving) จึงคิดจากวันที่ของวันถัดไปแทน มีเทสต์ด้วยร้าน `America/New_York` ตัวกรองของรายการ Work Order ยังเป็นแบบเดิม ไม่อยู่ในตั๋วนี้
- `isOverdue` ย้ายออกจาก `WorkOrdersService` ไป `conditions.ts` แล้วใช้ร่วม แทนการเขียนเงื่อนไขซ้ำใน `reports`
- ยอดรวมเงินรวมเป็น bigint เพราะ `quantity * unit_cost_satang` และผลรวม Payment เกินช่วงของ `integer` ได้ มีเทสต์

ที่ยังไม่ได้เทสต์:

- smoke ของ route ใหม่ (เพิ่มใน `routes.spec.ts` แล้ว แต่ไม่ได้รัน Playwright เพราะอีกงานใช้ port อยู่) และยังไม่ได้ build image ของ API
- ตัวเลขแต่ละตัวมาจากคนละ query ภายใต้ READ COMMITTED ถ้ามีการเขียนระหว่างอ่าน ตัวเลขอาจเห็นข้อมูลคนละจังหวะ
- ยังไม่ได้วัดความเร็วหรือดูแผน query ว่าใช้ index ใหม่
- `LAST_MONTH` ข้ามปี (ตอนอยู่เดือนมกราคม) ไม่มีเทสต์ตรง ๆ เพราะขึ้นกับวันที่รัน
