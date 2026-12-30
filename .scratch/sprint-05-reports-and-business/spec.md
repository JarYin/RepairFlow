# Sprint 5: รายงานและธุรกิจ

Status: needs-triage

ช่วงเวลา: 28 ธ.ค. 2569–10 ม.ค. 2570 ตาม Roadmap แตกตั๋วเมื่อ 28 ธ.ค. 2569

## เป้าหมาย

Owner เห็นภาพรวมของร้าน และมีวงจร Subscription จบเมื่อทุกตัวเลขมีเทสต์ที่เทียบกับข้อมูลต้นทาง ร้านที่หมดอายุเป็นแบบอ่านอย่างเดียว และ Platform Admin อ่านข้อมูลงานของร้านไม่ได้

ขอบเขตตาม [Roadmap](../../docs/roadmap.md#sprint-5-รายงานและธุรกิจ) กฎตาม [รายงาน](../../docs/architecture.md#รายงาน), [การเงิน](../../docs/architecture.md#การเงิน), [Platform Admin](../../docs/architecture.md#platform-admin), [ADR-0004](../../docs/adr/0004-jwt-in-httponly-cookies-checked-against-db.md), [ADR-0007](../../docs/adr/0007-simulated-subscription-payments.md), [ADR-0009](../../docs/adr/0009-platform-admin-cannot-read-shop-data.md) และ [ERD](../../docs/erd.md#ตาราง-platform-และตารางร่วม) หน้าจอตาม [wireframe Dashboard](../../docs/wireframes/dashboard.md) และ[ผลของสถานะร้าน](../../docs/wireframes/README.md#ส่วนที่ใช้ร่วมกัน)

AC ที่ตรวจรับใน Sprint นี้คือ AC-05 ส่วน Dashboard ตรวจรับด้วยสถานการณ์ทั้งสามแถวของปัญหาข้อ 6 ใน [PRD](../../docs/prd.md#ปัญหาและสถานการณ์ที่พิสูจน์ได้) และ User Story 13, 14, 17 และ 23

## เงื่อนไขก่อนเริ่ม

- **Sprint 4 ยังไม่ปิด:** ตั๋ว 05–12 อยู่ใน [PR #13](https://github.com/JarYin/RepairFlow/pull/13) ซึ่ง merge และ deploy แล้วเมื่อ 28 ธ.ค. 2569 smoke test ผ่าน ให้แตก branch ของ Sprint นี้จาก `main` AC-36 เดินบน URL จริงผ่านเมื่อ 29 ธ.ค. 2569 เหลือตรวจใบหมดอายุและงานปิด Sprint
- **Billing มีเส้นตาย:** [กติกา](../../docs/architecture.md#แผนและลำดับการตัดงาน)ให้ตัด billing ก่อน ถ้า Work Order ยังเดินจาก RECEIVED ถึง DELIVERED ไม่ได้เมื่อจบสัปดาห์ที่ 8 (27 ธ.ค.) วันนั้นผ่านไปแล้วโดยยังไม่ได้พิสูจน์บน URL จริง ตามตัวอักษรจึงเข้าเงื่อนไขตัด

**เจ้าของโปรเจกต์ตัดสินเมื่อ 28 ธ.ค. 2569:** ยังไม่ตัด เพราะโค้ดของ Workflow เสร็จและ CI ผ่าน เหลือตรวจบน production โดย billing (ตั๋ว 10–14) อยู่ท้าย Sprint และแยกออกได้ ถ้า [ตั๋ว 13 ของ Sprint 4](../sprint-04-quotation-portal-payment/issues/13-close-sprint-4.md) ยังไม่ผ่าน AC-36 บน URL จริงภายใน 3 ม.ค. 2570 ให้ตัด billing ทันทีโดยไม่ต้องถามซ้ำ

**29 ธ.ค. 2569:** AC-36 ผ่านบน URL จริงแล้ว เงื่อนไขตัดไม่เกิดขึ้น billing อยู่ใน Sprint ต่อ

## สิ่งที่ใช้ได้บน URL จริงเมื่อจบ Sprint

| ส่วน | บทบาท | พิสูจน์ด้วย |
|---|---|---|
| Dashboard และรายการต้นทางของทุกตัวเลข | Owner | integration และ E2E |
| ค้น Audit Log | Owner | integration และ E2E |
| หน้าร้านถูกระงับ | พนักงาน, Customer | integration และ E2E |
| ล็อกอิน, รายชื่อร้าน, ตัวเลขรวม, ระงับและเปิดร้าน, Audit Log ฝั่ง platform | Platform Admin | integration และ E2E |
| Trial, ชำระเงินแบบสาธิต และ Expired Shop แบบอ่านอย่างเดียว | Owner ชำระ / ทุกบทบาทเห็นผล | integration และ E2E |

## รอเจ้าของโปรเจกต์ตัดสิน

เอกสารไม่ได้กำหนดค่าเหล่านี้ ทั้งหมดอยู่ใน[ตั๋ว 10](issues/10-subscription-schema-and-trial.md) และไม่กระทบตั๋ว 01–09

| เรื่อง | ที่เสนอ |
|---|---|
| Trial ยาวเท่าไร | 14 วันนับจากสมัคร |
| รอบ Subscription และราคาที่แสดง | 30 วัน ราคา 299 บาท (ตัวเลขสมมติในหน้าสาธิต) |
| ร้านที่มีอยู่แล้วบน production | ได้ Trial 14 วันนับจากวันที่ migrate ไม่ใช่วันที่สมัคร ร้านเก่าจึงไม่หมดอายุทันที |

## การตัดสินใจที่เอกสารต้นทางยังไม่ได้กำหนด

เจ้าของโปรเจกต์ควรทบทวนรายการนี้ ถ้าไม่เห็นด้วยให้แก้ที่นี่และแก้ตั๋วที่เกี่ยวข้อง

### รายงานและ Audit Log

| เรื่อง | ที่เลือก | เหตุผล |
|---|---|---|
| ช่วงเวลาใช้กับตัวเลขใด | ระยะเวลาซ่อมเฉลี่ย รายได้ และต้นทุนความเสียหาย ส่วนงานตามสถานะ งานเกินกำหนด และงานของช่างเป็นภาพปัจจุบัน | นิยามของสามตัวหลังไม่มีวันที่ให้กรอง |
| ตัวเลือกช่วงเวลา | เดือนนี้ (ค่าเริ่มต้น), เดือนก่อน และกำหนดเอง API แปลงเป็นวันที่ตาม timezone ของ Shop แล้วคืนวันที่ที่ใช้จริง | browser อาจอยู่คนละ timezone กับร้าน |
| งานใดนับในระยะเวลาซ่อมเฉลี่ย | งานที่เป็น COMPLETED ในช่วงนั้น รวมงานที่ DELIVERED ไปแล้ว ถ้าไม่มีงานให้แสดง "-" ไม่ใช่ 0 | ค่าเฉลี่ยของงานที่ยังไม่จบไม่มีความหมาย |
| "ยังไม่ปิด" ในงานของช่าง | ทุกสถานะยกเว้น DELIVERED รวมงานที่ยังไม่มอบหมายเป็นแถว "-" | GLOSSARY ให้ Delivered เป็นจุดสิ้นสุด และ Cancelled ยังไม่ใช่ |
| รายได้ของงานที่ยกเลิก | นับ Payment ที่รับจริงทั้งหมด ไม่หักเงินที่ร้านต้องคืน | ระบบไม่บันทึกการคืนเงิน หน้า Dashboard ต้องบอกข้อจำกัดนี้ |
| ต้นทุนความเสียหาย | จำนวน × ต้นทุนต่อหน่วยของ `MARK_DEFECTIVE` ที่เหตุผลเป็น `REPAIR_DAMAGE` | ไม่รวม Store Damage และ DOA ตามนิยาม |
| route ค้น Audit Log อยู่ที่ไหน | โมดูล `reports` (`GET /api/audit-logs`) ส่วน `audit-logs` ยังเป็นผู้เขียนอย่างเดียว | ต้องแสดงชื่อผู้ทำ แต่ `audit-logs` เรียก `users` ไม่ได้ และ `reports` อ่านตารางของร้านได้โดยตรง ต้องแก้ตารางโมดูลใน architecture.md |

### Platform Admin

| เรื่อง | ที่เลือก | เหตุผล |
|---|---|---|
| ใครออก token | `platform` ออกเอง ด้วย `aud` `repairflow:platform`, cookie คนละชื่อ และ guard ของตัวเอง | [ERD](../../docs/erd.md#เอกสารยังไม่ได้กำหนด) ค้างไว้ และ `auth` กับ `platform` ไม่เรียกกันในกราฟโมดูล |
| การต่อฐานข้อมูล | pool แยกด้วย `PLATFORM_DATABASE_URL` และ role `app_platform` ถ้าไม่ตั้งค่า route ของ platform ตอบ 503 แต่ร้านใช้งานได้ปกติ | ค่าที่ลืมตั้งต้องไม่ทำให้ร้านล่ม |
| ตัวเลขการใช้งานรวม | จำนวน User และ Work Order ต่อร้าน จาก view `platform_usage_stats` | ตาม ERD และไม่มีข้อมูลรายแถว |
| การแก้ Subscription โดย Platform Admin | ไม่ทำ และไม่ให้สิทธิ์ `app_platform` แก้ `subscriptions` แม้ ERD เผื่อไว้ | ADR-0009 ให้ดูสถานะและระงับร้านเท่านั้น |
| เหตุผลการระงับ | ต้องกรอก เก็บใน `platform_audit_logs` ไม่แสดงให้ร้าน | ตรวจย้อนหลังได้ |
| อะไรลง Audit Log | ล็อกอินสำเร็จ, สร้างบัญชี, ระงับ และเปิดร้าน ไม่บันทึกการเปิดดูหน้า | เป็นการกระทำที่มีผล |

### Subscription

| เรื่อง | ที่เลือก | เหตุผล |
|---|---|---|
| ตรวจสถานะที่ไหน | จุดเดียวกับที่ตรวจ Suspended Shop คือ `ShopTransactionInterceptor` หลังอ่าน session และก่อน handler | architecture.md เขียนว่า global guard แต่ guard รันก่อนเปิด transaction จึงอ่านแถวที่ติด RLS ไม่ได้ |
| กฎของ Expired Shop | ปฏิเสธทุก method ที่แก้ข้อมูลด้วย 403 `SHOP_EXPIRED` เว้นแต่ route ที่ติด `@AllowedWhenExpired()` | route ใหม่ที่ลืมคิดเรื่องนี้จะปลอดภัยไว้ก่อน |
| route ที่ยกเว้น | Customer ตอบ Quotation, อ่าน Notification แล้ว, ออกจากระบบ, เปลี่ยน recovery codes และชำระ Subscription ส่วน route สาธารณะของการล็อกอินไม่ผ่านจุดนี้อยู่แล้ว | ร้านต้องจ่ายเงินเพื่อกลับมาใช้ได้ และ Customer ตอบได้ตามตารางสถานะร้าน |
| ใครชำระ | Owner เท่านั้น บทบาทอื่นเห็นแถบสถานะ | เป็นเงินของร้าน |
| จ่ายก่อนหมดอายุ | ต่อจากวันหมดอายุเดิม ถ้าหมดแล้วนับจากตอนที่รับ event | ไม่เสียวันที่เหลือ |
| โมดูล | เพิ่มเส้น `auth` → `billing` ในตารางโมดูล | การสมัครต้องเริ่ม Trial และทุก request ต้องอ่านสถานะ `billing` เรียกแค่ `shops` กับ `audit-logs` จึงไม่เกิดวงจร |

## ตั๋ว

| ตั๋ว | เรื่อง | Blocked by | Status |
|---|---|---|---|
| [01](issues/01-reports-api.md) | โมดูล `reports` และตัวเลขของ Dashboard | Sprint 4 PR #13 | `ready-for-agent` |
| [02](issues/02-source-rows.md) | รายการต้นทางของทุกตัวเลข | 01 | `ready-for-agent` |
| [03](issues/03-web-dashboard.md) | หน้า Dashboard | 02 | `ready-for-agent` |
| [04](issues/04-audit-log-search.md) | ค้น Audit Log | 01 | `ready-for-agent` |
| [05](issues/05-suspended-shop.md) | หน้าร้านถูกระงับ และเทสต์ทุกบทบาท | Sprint 4 PR #13 | `ready-for-agent` |
| [06](issues/06-platform-schema-and-role.md) | Schema ของ platform, role `app_platform` และ CLI สร้างบัญชี | Sprint 4 PR #13 | `ready-for-human` |
| [07](issues/07-platform-login.md) | ล็อกอินของ Platform Admin | 06 | `ready-for-human` |
| [08](issues/08-platform-shops-api.md) | API รายชื่อร้าน ตัวเลขรวม ระงับ และ Audit Log | 07 | `ready-for-human` |
| [09](issues/09-web-platform.md) | หน้า Platform Admin | 05, 08 | `ready-for-agent` |
| [10](issues/10-subscription-schema-and-trial.md) | Schema ของ Subscription และ Trial ตอนสมัคร | Sprint 4 ตั๋ว 13 (AC-36) | `needs-info` |
| [11](issues/11-expired-shop-read-only.md) | Expired Shop เป็นแบบอ่านอย่างเดียว | 10 | `ready-for-human` |
| [12](issues/12-mock-payment-provider.md) | `MockPaymentProvider` และ webhook | 11 | `ready-for-human` |
| [13](issues/13-web-subscription.md) | หน้า Subscription และแถบสถานะร้าน | 12 | `ready-for-agent` |
| [14](issues/14-subscription-in-platform.md) | สถานะ Subscription ในหน้า Platform Admin | 09, 10 | `ready-for-human` |
| [15](issues/15-sprint-e2e.md) | E2E ของเงื่อนไขจบ Sprint และตรวจ AC | 03, 04, 09, 13, 14 | `ready-for-agent` |
| [16](issues/16-close-sprint-5.md) | ปิด Sprint 5 บน production | 15 | `needs-triage` |

## เวลาและการตัดงาน

[กติกา](../../docs/roadmap.md#เมื่อทำไม่ทัน)ห้ามขยายวันจบ

| ช่วง | งาน |
|---|---|
| ถึง 3 ม.ค. | 01 → 02 → 03 และ 04, 05 พร้อมปิด Sprint 4 วันที่ 3 ม.ค. ตรวจเส้นตายของ billing |
| 4 ม.ค. | ตรวจ Dashboard บน URL จริงกลาง Sprint ไม่รอวันสุดท้าย |
| ถึง 6 ม.ค. | 06 → 07 → 08 → 09 |
| ถึง 9 ม.ค. | 10 → 11 → 12 → 13 → 14 |
| 10 ม.ค. | 15, 16 |

- **Deploy:** หนึ่ง PR ต่อหนึ่งตั๋ว merge เข้า `main` ตามบทเรียนของ [Sprint 4](../../docs/sprints/sprint-04.md#สิ่งที่จะปรับใน-sprint-ถัดไป) ตั๋วถัดไปที่ต่อกันเริ่มจาก `main` ที่ merge แล้ว
- **เลข migration:** ล่าสุดคือ `0005` ให้ใช้เลขถัดไปตามลำดับที่ merge ไม่จองเลขไว้ล่วงหน้า
- **ตัดก่อนถ้าไม่ทัน:** (1) การค้น Audit Log ฝั่ง platform และตัวเลขรวมในตั๋ว 08 และ 09 ให้เหลือดูและระงับร้าน ตามลำดับที่ 1 ของ[ลำดับการตัด](../../docs/architecture.md#แผนและลำดับการตัดงาน) การเขียน Audit Log ห้ามตัด (2) ช่วงเวลาแบบกำหนดเองใน Dashboard
- **ถ้าตัด billing:** ปิดตั๋ว 10–14 เป็น `wontfix` ตั๋ว 15 ตัดเรื่องที่ 3 แล้วบันทึกใน Sprint Log, Roadmap และ PRD ว่า AC-05 เหลือเฉพาะ Suspended Shop
- **ห้ามตัด:** เทสต์ที่เทียบตัวเลขกับข้อมูลต้นทาง และเทสต์ว่า `app_platform` อ่านข้อมูลงานไม่ได้

## สิ่งที่ต้องทำทุกตั๋ว

- เห็นเทสต์ล้มก่อนเขียนโค้ด หรือจดเหตุผลที่ไม่ได้เห็น
- จดจุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอลง Comments ทันที
- ตั๋ว `ready-for-human`: เจ้าของโปรเจกต์อ่านโค้ดก่อน merge และจดวันที่อ่านในตั๋ว
- เพิ่ม route ใหม่ใน [`routes.spec.ts`](../../apps/web/smoke/routes.spec.ts)

## ที่ยังไม่ทำ

- บัญชี Platform Admin ของเดโม, Demo Shop และ Cron (Sprint 6) Sprint นี้ทำแค่กฎว่า `is_read_only` แก้อะไรไม่ได้
- `shops.last_active_at` ตั้งค่าตอนสมัครครั้งเดียวและไม่มีโค้ดอัปเดต Cron ลบร้านใน Sprint 6 ต้องแก้ก่อนใช้
- Rollup ของรายงาน จนกว่าจะมีผลวัดว่าช้า
- การบันทึกการคืนเงิน

## งานค้างจาก Sprint ก่อน

ไม่นับเป็นตั๋วของ Sprint นี้ แต่ควรตัดสินก่อนเริ่มงานใหม่ตาม [Sprint Log](../../docs/sprints/sprint-04.md#สิ่งที่จะปรับใน-sprint-ถัดไป): การอัปเกรด Next.js ที่มี advisory, Playwright เริ่ม API ไม่ขึ้นเป็นครั้งคราว และ[ตั๋ว 04–10 กับ 14 ของ Sprint 1](../sprint-01-foundation/issues/) รวมการถอนโมดูล `spike`
