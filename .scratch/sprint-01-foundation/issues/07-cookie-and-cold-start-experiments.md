# 07: ทดลอง cookie และ cold start

**What to build:** มีโมดูล `spike` ที่ใช้ทดลองบน production ได้โดยคนนอกเรียกไม่ได้ และได้คำตอบว่า cookie แบบที่ออกแบบไว้ผ่าน proxy ได้จริงหรือไม่ และผู้ชมเดโมต้องรอ cold start นานแค่ไหน

**Blocked by:** 04

**Status:** ready-for-agent

- [x] ถ้าไม่ตั้ง environment flag จะไม่มี route ของ `spike` เลย
- [x] ทุก endpoint ต้องส่ง header ที่มีค่าลับตรงกัน โดยเทียบแบบ constant-time
- [x] เทสต์ยืนยันว่าเรียกโดยไม่มีค่าลับหรือค่าลับผิดแล้วไม่สำเร็จ
- [ ] Browser ได้ cookie แบบ httpOnly, Secure และ `SameSite=Strict` จากโดเมนของ Web และส่งกลับถึง API ใน request ถัดไป
- [ ] วัด cold start 5 ครั้งหลังไม่มี traffic และบันทึกค่ากลาง โดยผ่านเมื่อไม่เกิน 10 วินาที
- [ ] บันทึกผลพร้อมตัวเลขสำหรับ Sprint Log และถ้าไม่ผ่านต้องมี ADR ใหม่

## Comments

**สถานะ (2026-12-06): โค้ดเสร็จ ยังไม่มีผลบน production**

เจ้าของโปรเจกต์เลื่อนการ deploy ขึ้น Vercel ไปหลังจบ Sprint 1 (ดู Comments ของตั๋ว 04) ตั๋วนี้จึงทำได้เท่าที่ตรวจในเครื่อง และยังไม่ติ๊กข้อที่ต้องใช้ production

**สิ่งที่ทำแล้ว**

- โมดูล `apps/api/src/spike/` (`SpikeModule`, `SpikeController`, `SpikeSecretGuard`) ลงทะเบียนใน `AppModule` เฉพาะเมื่อ `SPIKE_ENABLED=true`
- ทุก route ต้องมี header `x-spike-secret` เทียบกับ `SPIKE_SECRET` ด้วย `timingSafeEqual` บน SHA-256 ของทั้งสองค่า (กันการรั่วของความยาว) ถ้าตั้ง flag แต่ไม่มี `SPIKE_SECRET` แอปจะไม่เริ่มทำงาน แทนที่จะเปิด route โดยไม่มีค่าลับ
- Route: `GET /api/spike/ping` (คืน `uptimeSeconds` ของ process), `GET /api/spike/cookie/set` (ตั้ง cookie `spike_probe` แบบ `HttpOnly; Secure; SameSite=Strict; Path=/api/spike`), `GET /api/spike/cookie/check` (บอกว่า cookie ถูกส่งกลับมาหรือไม่)
- ไม่แตะฐานข้อมูล จึงไม่ปลุก Neon
- เทสต์ `apps/api/test/spike.e2e-spec.ts` (13 กรณีที่รันจริง รวมกรณีไม่ตั้ง flag, ไม่มีค่าลับ, ค่าลับผิดทั้งความยาวเท่า/ต่าง/ว่าง) จะถูกลบพร้อมโมดูลในตั๋ว 10
- สคริปต์ `apps/api/scripts/measure-cold-start.mjs` วัดเวลาเรียก `/api/spike/ping` ผ่านโดเมนของ Web หลังเงียบ แล้วหาค่ากลางเทียบเกณฑ์ 10 วินาที รอบที่ชนกับ instance ที่ยังอุ่น (process อายุเกิน 30 วินาที) จะไม่ถูกนับ

**ตรวจในเครื่องแล้ว (ไม่ใช่หลักฐานของ production)**

- รัน API ด้วย flag กับ `next dev` แล้วเรียกผ่าน `http://localhost:3000/api/spike/*`: ไม่มี header ได้ 401, `Set-Cookie` ผ่าน rewrite ครบ `HttpOnly; Secure; SameSite=Strict` และ cookie ที่ส่งกลับถูก `check` ตอบ `received: true` (ทดสอบด้วย curl ไม่ใช่ browser)
- สคริปต์วัดรันได้และปฏิเสธนับรอบที่เจอ instance อุ่น
- `pnpm lint`, `depcruise`, `test`, `test:e2e`, `test:integration`, `tsc` ผ่านทั้งหมด

**สิ่งที่เหลือ (ต้อง deploy ก่อน)**

1. ตั้ง `SPIKE_ENABLED=true` และ `SPIKE_SECRET` เป็น secret ของ API บน Vercel
2. ทดสอบ cookie ใน browser จริงบนโดเมนของ Web: เปิดคอนโซลที่โดเมนนั้นแล้วรัน `fetch('/api/spike/cookie/set', {headers: {'x-spike-secret': '<secret>'}})` ตามด้วย `fetch('/api/spike/cookie/check', {headers: {...}}).then(r => r.json())` ต้องได้ `received: true` และ `document.cookie` ต้องไม่เห็น `spike_probe`
3. รัน `SPIKE_SECRET=... node apps/api/scripts/measure-cold-start.mjs https://<web-domain>` (5 รอบ รอรอบละ 20 นาทีโดยค่าเริ่มต้น ซึ่งเป็นการเดาว่า Vercel เก็บ function ไว้อุ่นนานเท่าไร ปรับได้ด้วยอาร์กิวเมนต์ที่ 3)
4. บันทึกตัวเลขลง Sprint Log, ติ๊ก `architecture.md` และเขียน ADR ใหม่ถ้าไม่ผ่าน

**ข้อสังเกต:** `next dev` (Next.js 16.4.3) พิมพ์คำเตือนว่ารุ่นนี้มีช่องโหว่ที่รู้จักแล้ว ยังไม่ได้ตรวจหรืออัปเกรดในตั๋วนี้

**ข้อควรรู้จาก code review**

- ค่าที่ `measure-cold-start.mjs` วัดเป็นขอบล่างของสิ่งที่ผู้ชมเดโมรอ เพราะ `ping` ไม่แตะ Postgres จึงไม่รวมเวลาที่ Neon ตื่น เกณฑ์ 10 วินาทีของตั๋วนี้ตัดสินจากค่านี้ตาม spec แต่ควรวัดซ้ำกับ route ที่แตะฐานข้อมูลหลังตั๋ว 08 เพิ่มแล้วก่อนสรุปว่าผู้ชมรอไม่เกิน 10 วินาที
- สคริปต์ตัดสิน PASS/FAIL ต่อเมื่อมี 5 รอบที่เจอ instance เย็นจริง ถ้าน้อยกว่านั้นหรือชนกับ instance ที่ยังอุ่นจะรายงาน INCONCLUSIVE ไม่ใช่ FAIL และถ้าเรียกพลาดบางรอบจะเก็บผลรอบที่วัดแล้วไว้
- สคริปต์พึ่ง route `ping` จึงต้องถูกลบพร้อมโมดูลในตั๋ว 10 ด้วย
- curl ที่ใช้ตรวจในเครื่องไม่บังคับ `Secure` จึงบอกได้แค่ว่า `Set-Cookie` ผ่าน rewrite ครบ ไม่ได้พิสูจน์ว่า browser ส่ง cookie กลับ ข้อนั้นยังต้องทดสอบใน browser บน production
- `cookie/check` ตรวจแค่ชื่อ cookie ไม่ตรวจค่า จึงพิสูจน์การส่งกลับถึง API ไม่ใช่ความถูกต้องของค่า ซึ่งเพียงพอสำหรับคำถามของการทดลอง
