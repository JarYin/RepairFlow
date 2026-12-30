# 02: รายการต้นทางของทุกตัวเลข

**Blocked by:** 01

**Status:** ready-for-agent

ทุกตัวเลขหลักต้องมี API ที่คืนรายการซึ่งรวมกันได้เท่าตัวเลขนั้น ปลายทางของแต่ละตัวอยู่ใน[ตารางของ wireframe](../../../docs/wireframes/dashboard.md)

- [x] รายการ Work Order กรองงานที่ยังไม่ DELIVERED และงานที่ยังไม่มอบหมายได้ ใช้ร่วมกับตัวกรองเดิมได้ (ตัวกรองสถานะ, `overdue` และ `technicianId` มีแล้ว)
- [x] `GET /api/stock-movements` กรองตาม `defectReason` และช่วงวันที่ตาม timezone ของ Shop ได้ และคืนต้นทุนรวมของทั้งผลการกรอง ไม่ใช่เฉพาะหน้านั้น ยังเป็นของ Owner เท่านั้น
- [x] `GET /api/reports/revenue`: วันที่, เลข Work Order, ยอด, วิธีชำระ, ผู้รับเงิน และยอดรวมทั้งช่วง แบ่งหน้า
- [x] `GET /api/reports/repair-times`: เลข Work Order, เวลา RECEIVED, เวลา COMPLETED, ระยะเวลา และค่าเฉลี่ยทั้งช่วง แบ่งหน้า
- [x] ตัวเลขใน Dashboard กับยอดรวมของรายการใช้เงื่อนไขชุดเดียวกันในโค้ด ถ้าอยู่คนละโมดูลให้เทสต์เป็นตัวจับว่าไม่เพี้ยนจากกัน
- [x] เทสต์: สำหรับทุกตัวเลขของตั๋ว 01 เดินทุกหน้าของรายการต้นทางแล้วรวมเอง ได้เท่ากับตัวเลขใน Dashboard โดยมีข้อมูลเกินหนึ่งหน้า
- [x] เทสต์: สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้
- [x] เพิ่ม route ใน smoke test
- [ ] merge และ deploy

## Comments

โค้ดเสร็จและเทสต์ผ่านในเครื่อง (31 ธ.ค. 2569): [`report-sources.integration-spec.ts`](../../../apps/api/test/report-sources.integration-spec.ts) (80 เทสต์), integration ทั้งชุด (980) รันด้วย `--testTimeout=60000 --hookTimeout=60000` เพราะเครื่องโหลดหนัก, unit, API e2e (34), lint, depcruise และ build ยังไม่ได้ merge หรือ deploy

สิ่งที่สร้าง:

- `GET /api/work-orders` เพิ่ม `open=true` (ยังไม่ DELIVERED) และ `unassigned=true` (ไม่มี Technician) ใช้ร่วมกับตัวกรองเดิมได้ กดแถวของ Technician บน Dashboard คือ `open=true&technicianId=…` ส่วนแถวยังไม่มอบหมายคือ `open=true&unassigned=true`
- `GET /api/stock-movements` เพิ่ม `defectReason`, `from`, `to` และคืน `totalCostSatang` ของทั้งผลการกรอง
- `GET /api/reports/revenue` คืน `{ from, to, timezone, items: [{ id, receivedAt, workOrder: { id, number }, amountSatang, method, receivedBy }], revenueSatang, total, page, pageSize }`
- `GET /api/reports/repair-times` คืน `{ from, to, timezone, items: [{ workOrder, receivedAt, completedAt, repairSeconds }], averageRepairSeconds, total, page, pageSize }`
- contract และ OpenAPI ใน `packages/contracts` และ route ใหม่สองตัวใน `routes.spec.ts`
- เงื่อนไขต้นทุนความเสียหายย้ายไป `inventory/conditions.ts` เพื่อให้ประวัติ Stock Movement กับ Dashboard ใช้ชุดเดียวกัน (`inventory` เรียก `reports` ไม่ได้) รายได้และระยะเวลาซ่อมเฉลี่ยของ Dashboard กับของรายการมาจาก method เดียวกัน

สิ่งที่ตัดสินเพิ่มระหว่างทำ (ทบทวนได้):

- รายการใน `reports` รับ `range` หรือ `from` กับ `to` แบบเดียวกับ Dashboard หน้าละ 20 แถว ใหม่สุดก่อน
- วันที่ของแต่ละแถวส่งเป็นเวลา (ISO) พร้อม `timezone` ของร้าน หน้าเว็บต้องแสดงตาม timezone นั้น ไม่ใช่ของ browser
- `from` กับ `to` ของ Stock Movement ต้องส่งคู่กัน ไม่รับ `range` หน้าเว็บส่งวันที่ที่ Dashboard คืนมา
- `defectReason` หมายถึง `MARK_DEFECTIVE` ที่มีเหตุผลนั้น ส่วน `totalCostSatang` เมื่อไม่กรอง `defectReason` เป็นผลรวมของทุกชนิดที่มีต้นทุน (รับเข้า เบิก เสียปนกัน) จึงมีความหมายเมื่อกรองแล้วเท่านั้น
- **เปลี่ยนการคำนวณของตั๋ว 01:** ระยะเวลาซ่อมเฉลี่ยเป็นค่าเฉลี่ยของวินาทีที่ปัดแล้วของแต่ละงาน เพื่อให้รายการเฉลี่ยได้เท่าตัวเลขพอดี ต่างจากเดิมไม่เกิน 1 วินาที

การเห็น red: เขียนเทสต์ก่อนโค้ด รันแล้วล้ม 55 จาก 80 ข้อ (route ใหม่ตอบ 404 และตัวกรองใหม่ถูกเมิน) ข้อที่ผ่านคือข้อที่ตัวกรองเดิมให้คำตอบเดียวกันอยู่แล้ว ข้อที่ล้มเพราะ 404 อย่างเดียวจึงใส่บั๊กหลังเขียนโค้ดแล้วคืน: ไม่เช็กสิทธิ์ของรายได้ (ล้ม 3), กรองวันที่ของ Stock Movement แบบ UTC (ล้ม 2), เฉลี่ยจากเวลาที่ยังไม่ปัด (ล้ม 1)

จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ:

- ค่าเฉลี่ยของตั๋ว 01 เฉลี่ยจากเวลาระดับ microsecond แต่รายการแสดงเป็นวินาที สองตัวจึงปัดต่างกันได้ แก้ให้ใช้ expression เดียวกันและมีเทสต์
- ตัวเลขที่ AI เขียนไว้ในเทสต์ของ `unassigned=true&overdue=true` ผิด (30) เทสต์ล้มหลังเขียนโค้ด นับใหม่จาก seed ได้ 35
- เทสต์กับ lint ผ่านแต่ `nest build` ล้ม เพราะ Drizzle มองเวลาของตาราง alias ว่าอาจเป็น null ทั้งที่เป็น inner join
- helper ที่ seed ข้อมูลของตั๋ว 01 ย้ายไป [`report-seed.ts`](../../../apps/api/test/report-seed.ts) ใช้ร่วมกันแทนการคัดลอก

ที่ยังไม่ได้เทสต์:

- smoke ของ route ใหม่ (เพิ่มแล้วแต่ไม่ได้รัน Playwright เพราะอีกงานใช้ port อยู่) และยังไม่ได้ build image ของ API
- ตัวเลขรวมกับแถวของหน้าอ่านคนละ query ภายใต้ READ COMMITTED และแบ่งหน้าด้วย offset ถ้ามีการเขียนระหว่างเดินหน้า แถวอาจเลื่อนหรือยอดอาจไม่ตรงชั่วขณะ
- ยังไม่ได้วัดความเร็วหรือดูแผน query
- หน้าเว็บยังไม่รู้จัก `open` และ `unassigned` เป็นงานของ[ตั๋ว 03](03-web-dashboard.md)
