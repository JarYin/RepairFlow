# 05: หน้าร้านถูกระงับ และเทสต์ทุกบทบาท

**Blocked by:** [Sprint 4 PR #13](https://github.com/JarYin/RepairFlow/pull/13)

**Status:** ready-for-agent

API ปฏิเสธ Suspended Shop ด้วย 403 `SHOP_SUSPENDED` ตั้งแต่ Sprint 2 แต่เว็บแสดงแค่กล่อง error และเทสต์ครอบแค่ `me` ของ Owner ตั๋วนี้ทำส่วนของ AC-05 เรื่อง Suspended Shop ให้ครบ ในเทสต์ให้ตั้ง `suspended_at` ด้วย SQL เพราะปุ่มระงับมาในตั๋ว 08

- [x] พนักงานและ Customer เห็นเฉพาะหน้า "ร้านถูกระงับ ใช้งานไม่ได้" ตาม[wireframe](../../../docs/wireframes/README.md#ส่วนที่ใช้ร่วมกัน) ไม่มีเมนูของร้าน แต่ออกจากระบบได้
- [x] ร้านที่ถูกระงับระหว่างเปิดหน้าอยู่: คำขอถัดไปไม่ว่าอ่านหรือเขียนพาไปหน้านั้น
- [x] ออกจากระบบได้จริงแม้ร้านถูกระงับ (ตอนนี้ทำไม่ได้: `POST /api/auth/logout` ผ่าน `actorFor` ซึ่งตอบ 403 `SHOP_SUSPENDED` ก่อนเพิกถอน session)
- [x] ล็อกอิน, refresh, รับลิงก์เชิญ, reset และ recovery ของร้านที่ถูกระงับใช้ไม่ได้ และรหัสผ่านไม่ถูกเปลี่ยน
- [x] เปิดร้านกลับแล้วใช้งานต่อได้ทันทีด้วยข้อมูลเดิม
- [x] เทสต์ integration ชื่ออ้าง AC-05: ทุกบทบาทรวม Customer ถูกปฏิเสธทุก route ที่ต้องล็อกอิน ยกเว้นการออกจากระบบ โดยอ่าน route จาก Nest แบบเดียวกับ [`customer-role.integration-spec.ts`](../../../apps/api/test/customer-role.integration-spec.ts)
- [x] E2E: ระงับร้านแล้วทั้งพนักงานและ Customer เห็นหน้าร้านถูกระงับ
- [ ] merge และ deploy

## Comments

โค้ดเสร็จในเครื่อง (30 ธ.ค. 2569): [`suspended-shop.integration-spec.ts`](../../../apps/api/test/suspended-shop.integration-spec.ts) (17 เทสต์) และ [`suspended-shop.spec.ts`](../../../apps/web/e2e/suspended-shop.spec.ts) (E2E 1 เรื่อง) ไม่มี migration ใหม่ ยังไม่ได้ merge หรือ deploy

สิ่งที่ทำ:

- การตรวจ Suspended Shop ของคำขอที่ล็อกอินแล้วย้ายจาก `AuthService.liveSession` มาอยู่ที่ `ShopTransactionInterceptor` จุดเดียว หลังอ่าน session และก่อน handler route ที่ใช้ได้แม้ร้านถูกระงับต้องติด `@AllowedWhenSuspended()` ตอนนี้มีแค่ `POST /api/auth/logout` route ใหม่ที่ไม่ติดจึงถูกปฏิเสธเอง ส่วน route สาธารณะที่ให้ session (ล็อกอิน, รับลิงก์, recover, refresh) เรียก `refuseSuspended` ใน `AuthService`
- **route ใหม่ `POST /api/auth/refresh/revoke`:** เพิกถอน session ด้วย refresh token ต้องผ่าน `Origin` และ CSRF token ของ session นั้น อยู่ใต้ path ของ refresh เพราะ browser ส่ง refresh cookie ไป path นั้นเท่านั้น เว็บเรียก `logout` ก่อน ถ้าไม่สำเร็จจึงเรียก route นี้ (เพิ่มใน `routes.spec.ts`, OpenAPI และ architecture.md)
- เว็บ: หน้า `/suspended` มีแค่ชื่อ RepairFlow, ข้อความ และปุ่มออกจากระบบ `api()` ซึ่งทุกคำขอผ่านจุดเดียว พาไปหน้านี้เมื่อได้ 403 `SHOP_SUSPENDED` ยกเว้นฟอร์มล็อกอิน, รับลิงก์ และ recover ที่แสดงข้อความในฟอร์มตามเดิม โหลดหน้านี้ซ้ำหลังร้านเปิดแล้วจะกลับหน้าแรกของบทบาทนั้น
- รูปภาพของงานโหลดด้วย `<img>` ซึ่งอ่านรหัส error ไม่ได้ เมื่อโหลดไม่ได้จึงเรียก `me` หนึ่งครั้ง
- ฟังก์ชันอ่าน route จาก Nest ย้ายไป [`test/routes.ts`](../../../apps/api/test/routes.ts) ใช้ร่วมกับเทสต์ของ Customer
- `apps/web` มี `pg` เป็น devDependency ให้ E2E ตั้ง `suspended_at`

การเห็น red ก่อน:

- integration ล้ม 10 จาก 17 ก่อนเขียนโค้ด (logout ได้ 403 `SHOP_SUSPENDED`, route revoke ได้ 404) E2E ล้มที่การเขียนครั้งแรกหลังระงับ เพราะหน้ายังอยู่ที่ฟอร์มเดิม
- เทสต์อีก 7 ข้อผ่านตั้งแต่ก่อนแก้ เพราะเป็นพฤติกรรมที่มีตั้งแต่ Sprint 2 จึงปิดการตรวจทีละจุดเพื่อดูว่าเทสต์จับได้: ปิดใน interceptor ล้ม 5, ปิดใน `startSession` ล้ม 1, ปิดใน `refresh` ล้ม 5 แล้วคืนโค้ด

จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ:

- แบบแรกคือให้ `logout` ข้ามการตรวจร้านอย่างเดียว ซึ่งไม่พอ access token อายุ 10 นาที หลังจากนั้นเว็บต้อง refresh ก่อน และ refresh ของร้านที่ถูกระงับถูกปฏิเสธ จึงออกจากระบบไม่ได้จริง และ session ยังใช้ได้อีกเมื่อร้านเปิด จึงเพิ่ม route revoke
- เมื่อย้ายการตรวจออกจาก `liveSession` ต้องใส่คืนใน `refresh` เอง เพราะ route สาธารณะไม่ผ่าน interceptor
- E2E แรกออกจากระบบและอ่านหน้าด้วย access token ที่ยังไม่หมดอายุเป็นส่วนใหญ่ จึงแก้ให้ Customer ลบ `rf_access` ก่อนอ่าน เพื่อให้ browser เดินผ่านการ refresh ที่ถูกปฏิเสธและการ revoke จริง

สำหรับ [ตั๋ว 11](11-expired-shop-read-only.md): ใส่การตรวจ Expired Shop ใน `ShopTransactionInterceptor` ต่อจาก `refuseSuspended` และประกาศ `@AllowedWhenExpired()` ข้าง `@AllowedWhenSuspended()` ใน `actor.ts` route `refresh/revoke` เป็น route สาธารณะ ไม่ผ่านจุดนี้

ยังไม่ได้ทดสอบ:

- รูปภาพที่โหลดไม่ได้เพราะร้านถูกระงับ (การเรียก `me` จาก `<img>`)
- ออกจากระบบตอนเน็ตหลุด: เว็บพาไปหน้าล็อกอินแม้ session ยังไม่ถูกเพิกถอน เป็นพฤติกรรมเดิมที่ไม่ได้แก้
- คำขอที่ผ่านการตรวจไปแล้วก่อนร้านถูกระงับจะ commit ได้ตามปกติ ไม่มีเทสต์ของจังหวะนี้ (ตั๋ว 08 ที่เพิ่มปุ่มระงับควรรู้)
- smoke test กับ URL จริง (ต้องรอ deploy)

ผลการรันก่อน commit (31 ธ.ค. 2569 บนเครื่องที่มีโปรแกรมอื่นกิน CPU เกือบเต็ม):

- `pnpm lint`, `pnpm depcruise`, `pnpm test` (contracts 6, api 116) และ `pnpm test:e2e` (34) ผ่าน
- integration: ค่าเวลาปกติผ่าน 890 จาก 892 อีก 2 ข้อหมดเวลา 5 วินาที รัน 2 ไฟล์นั้นซ้ำผ่าน 42/42 และรอบก่อนที่ขยายเวลาเป็น 60 วินาทีผ่าน 892/892
- Playwright: ผ่าน 25 จาก 26 โดยเปิด server เองให้ Playwright ใช้ต่อ (`node dist/main` ที่ Playwright เปิดเองล้มเป็นบางครั้ง ยังไม่รู้สาเหตุ) ข้อที่ล้มคือ `shops.spec.ts` การเชิญ Customer ซึ่งหมดเวลา 5 วินาทีตอนเตรียมข้อมูล รันข้อนั้นซ้ำผ่าน 2/2
- smoke `routes` และ `login` กับ server ในเครื่องผ่าน 21/21
- `pnpm build` ผ่านเมื่อสั่งซ้ำ รอบแรก Next.js หยุดเพื่อเตือนว่ารุ่นที่ใช้มี advisory (หยุดเฉพาะเมื่อรันโดย agent) ไม่ได้อัปเกรดในตั๋วนี้

พบระหว่างทดสอบ ไม่ได้แก้ในตั๋วนี้:

- `startDiagnosing` ใน `full-workflow.spec.ts` รอข้อความ "กำลังตรวจ" ซึ่งปุ่ม "→ กำลังตรวจ" มีอยู่แล้ว จึงไม่ได้รอให้เปลี่ยนสถานะเสร็จ เครื่องช้าแล้วจะค้างที่ปุ่ม "ออก Quotation" ลองให้รอปุ่มนั้นหายไปแทน ทั้ง 4 ข้อของไฟล์ผ่าน
- ฟอร์มล็อกอิน, รับลิงก์, recover และสมัครร้านไม่มี `method="post"` กดส่งก่อนหน้าโหลด script เสร็จ browser จะส่งแบบ GET และรหัสผ่านไปอยู่ใน URL (เห็นจากฟอร์มล็อกอินตอนเครื่องช้า)
