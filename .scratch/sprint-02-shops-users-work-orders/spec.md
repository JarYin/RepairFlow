# Sprint 2: ร้าน ผู้ใช้ และ Work Order

Status: ready-for-agent

ช่วงเวลา: 16–29 พ.ย. 2569 ตาม Roadmap

## เป้าหมาย

พนักงานสองร้านใช้งานพร้อมกันบน URL จริงได้โดยเห็นข้อมูลข้ามร้านไม่ได้ มีเทสต์ RLS และเทสต์สิทธิ์แบบ matrix และการเปลี่ยนสถานะที่ผิดกฎถูกปฏิเสธ

ขอบเขตตาม [Roadmap](../../docs/roadmap.md#sprint-2-ร้าน-ผู้ใช้-และ-work-order) กฎตาม [architecture.md](../../docs/architecture.md) และ ADR-0001 ถึง 0004 AC ที่ตรวจรับได้ใน Sprint นี้คือ AC-01 ถึง 04 (เฉพาะพนักงาน), AC-07 ถึง 10 และ AC-33

## สถานะที่ Sprint นี้เดินได้

Quotation ยังไม่มีจนถึง Sprint 4 ดังนั้นบน URL จริงเดินได้ RECEIVED → DIAGNOSING → CANCELLED → DELIVERED เส้นที่เกิดจากการส่งหรือตอบ Quotation อยู่ใน transition table แล้วแต่ API เปลี่ยนสถานะโดยตรงปฏิเสธ ส่วน IN_PROGRESS → COMPLETED → DELIVERED ตรวจด้วยเทสต์โดยตั้งสถานะตั้งต้นในฐานข้อมูล

## การตัดสินใจที่เอกสารต้นทางยังไม่ได้กำหนด

เจ้าของโปรเจกต์ควรทบทวนรายการนี้ ถ้าไม่เห็นด้วยให้แก้ที่นี่และเปิด ticket

| เรื่อง | ที่เลือก | เหตุผล |
|---|---|---|
| หา Shop ก่อนล็อกอิน | ฟังก์ชัน `shop_id_for_slug` แบบ `SECURITY DEFINER` คืนเฉพาะ `id` | ตามทางที่ ERD เสนอว่าแคบที่สุด |
| CLI กู้บัญชี Owner ใช้ role ใด | Migration role ออกลิงก์ reset และเขียน `audit_logs` โดย actor เป็น null | เป็นงานนอกระบบที่ตั้งใจทำและมีบันทึก ตามแนว ADR-0009 |
| Promised Date | ไม่บังคับ | AC-07 บอกว่าเก็บ ไม่ได้บอกว่าต้องกรอก |
| ใครแนบรูปหลังเปิดงาน | Owner, Receptionist และ Technician ที่รับมอบหมาย | คนที่เปิดงานกับคนที่ซ่อม |
| Customer ใน Sprint นี้ | ถูกปฏิเสธทุก endpoint | บัญชี Customer และ Portal อยู่ Sprint 4 จึงปิดไว้ก่อน |
| เลข Work Order | เลขเรียงต่อ Shop แสดงเป็น `WO-<เลข>` | wireframe ใช้เลขแบบนี้ แต่ ERD ยังไม่มีคอลัมน์ |
| `work-orders` เรียก `users` | อนุญาต | ต้องตรวจว่าผู้รับมอบหมายเป็น Technician และแสดงชื่อ โดยไม่เกิดวงจร |
| มอบหมายงานที่ DELIVERED | ไม่ได้ | เป็นจุดสิ้นสุด |
| ตัวจำกัดการสมัคร | 3 ร้านต่อ IP ต่อวัน และ 30 ร้านต่อวัน ปรับด้วย env | architecture ระบุว่าต้องมีแต่ไม่ระบุตัวเลข |
| ตัวจำกัดการล็อกอิน | ผิด 5 ครั้ง ล็อก 15 นาที ต่อ `(shop, login_id)` | เช่นเดียวกัน |
| อายุลิงก์ | เชิญ 72 ชั่วโมง, reset 24 ชั่วโมง | เช่นเดียวกัน |
| อายุ session | refresh token 7 วัน และ session สูงสุด 30 วัน | เช่นเดียวกัน |
| URL หน้าพนักงาน | `/work-orders` ไม่ใส่ slug | session บอก Shop อยู่แล้ว ส่วนล็อกอินยังเป็น `/s/:shopSlug/login` |

## ที่ยังไม่ทำ

- Subscription, Expired Shop และหน้า Platform Admin (Sprint 5) Sprint นี้ตรวจเฉพาะ Suspended Shop
- Customer Portal, ลิงก์เชิญ Customer, Quotation, Payment (Sprint 4)
- Part และคลัง (Sprint 3)
- หน้าค้น Audit Log (Sprint 5)

## ข้อกังวลจาก Sprint 1

[ตั๋ว 04, 06–10, 14](../sprint-01-foundation/issues/) ยังไม่มีผลบน production โดยเฉพาะ `SET LOCAL` ผ่าน pooler ของ Neon (ตั๋ว 08) ซึ่ง RLS ทั้งระบบพึ่งอยู่ Sprint นี้พัฒนาและทดสอบกับ Postgres ในเครื่อง และต้องรันการทดลองนั้นก่อนเปิดให้ใช้จริง

## ที่ต่างจาก architecture.md

- **shadcn/ui:** ยังไม่ได้ติดตั้ง หน้าจอใช้ component เล็กๆ ของโปรเจกต์ใน `apps/web/src/components/ui.tsx` กับ Tailwind
- **`cacheComponents`:** ปิด เพื่อใช้ CSP แบบ nonce

## ที่ควรรู้สำหรับคนตรวจ

- ไฟล์ที่ควรอ่านก่อน: [migration](../../apps/api/drizzle/0001_shops_users_work_orders.sql), [`apps/api/src/auth/`](../../apps/api/src/auth/), [`database.service.ts`](../../apps/api/src/database/database.service.ts), [`secrets.ts`](../../apps/api/src/users/secrets.ts)
- ตัวจำกัดการสมัครอ่าน IP จาก `x-real-ip` และ `x-forwarded-for` ซึ่ง Vercel เป็นผู้ตั้ง ยังไม่ได้ยืนยันบน production
- ถ้า commit ล้มเหลวหลังอัปโหลดรูปแล้ว ไฟล์จะค้างใน Blob โดยไม่มีแถวอ้างถึง
- คนนอกที่รู้ slug กับชื่อผู้ใช้ ทำให้บัญชีนั้นถูกล็อก 15 นาทีได้ด้วยการเดาผิด เป็นผลของการล็อกตามชื่อ
- `login_attempts` และ `signup_counters` ยังไม่มีงานลบแถวเก่า (Cron อยู่ Sprint 6)
