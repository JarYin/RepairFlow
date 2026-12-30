# 15: E2E ของเงื่อนไขจบ Sprint และตรวจ AC

**Blocked by:** 03, 04, 09, 13, 14

**Status:** ready-for-agent

แต่ละตั๋วมี E2E ของตัวเองแล้ว ตั๋วนี้เดินข้ามส่วนและตรวจว่าครบ [เงื่อนไขจบ](../spec.md#เป้าหมาย)

- [ ] เรื่องที่ 1: เดิน Work Order จาก RECEIVED ถึง DELIVERED พร้อม Repair Damage หนึ่งชิ้น แล้ว Dashboard เปลี่ยนตามทุกตัวเลขที่เกี่ยว และ Audit Log ค้นเจอขั้นตอนนั้น
- [ ] เรื่องที่ 2: Platform Admin ใช้ทุกหน้าของตนได้ แต่ใช้ session นั้นเรียก API ของ Work Order, Customer, Dashboard และ Audit Log ของร้านไม่ได้
- [ ] เรื่องที่ 3: Trial → หมดอายุ → อ่านอย่างเดียว → ชำระ → ใช้งานได้ และร้านถูกระงับแม้ Subscription ยังใช้งานอยู่
- [ ] [`ac-coverage.spec.ts`](../../../apps/api/test/ac-coverage.spec.ts) ตรวจ AC-05 ด้วย
- [ ] ตารางใน Comments: ทุกตัวเลขของรายงานคู่กับเทสต์ที่เทียบกับข้อมูลต้นทาง และทั้งสามแถวของปัญหาข้อ 6 ใน[PRD](../../../docs/prd.md#ปัญหาและสถานการณ์ที่พิสูจน์ได้)คู่กับชื่อเทสต์
- [ ] ชุดเทสต์ทั้งหมดผ่านใน CI ด้วยค่า timeout เริ่มต้น
- [ ] merge และ deploy

## Comments
