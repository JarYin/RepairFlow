# 12: E2E RECEIVED ถึง DELIVERED ทุกบทบาท

**Blocked by:** 06, 07, 08, 11

**Status:** ready-for-agent

- [x] E2E หนึ่งเรื่องตาม AC-36: Receptionist เปิดงาน มอบหมาย ส่ง Quotation และเชิญ Customer, Technician เริ่มตรวจ, Customer อนุมัติใน Portal, Technician Issue และ COMPLETED, Receptionist รับเงินบางส่วนสองครั้งและคืนเครื่อง, Customer เห็น DELIVERED และ Status History ครบ
- [x] E2E: Quotation เพิ่มเติมระหว่าง IN_PROGRESS ที่ Customer ปฏิเสธ แล้วงานกลับ IN_PROGRESS และยอดไม่เปลี่ยน
- [x] E2E: ยกเลิกงานหลังเบิกบางส่วน รับเงินตามที่เบิก แล้วคืนเครื่อง
- [x] E2E: Customer เปิด URL งานของ Customer อื่นแล้วไม่พบข้อมูล
- [x] รัน integration และ E2E ทั้งชุดซ้ำ 3 รอบไม่ flaky
- [x] ตรวจว่าทุก AC ของ Sprint นี้มีเทสต์ที่ชื่ออ้างรหัส AC ตาม [Test Plan](../../../docs/prd.md#test-plan)

## Comments

เทสต์เสร็จและผ่านในเครื่อง (20 ธ.ค. 2569): [`full-workflow.spec.ts`](../../../apps/web/e2e/full-workflow.spec.ts) สี่เรื่อง กับ [`ac-coverage.spec.ts`](../../../apps/api/test/ac-coverage.spec.ts) ที่อ่านชื่อเทสต์ทั้ง repo แล้วล้มถ้า AC ของ Sprint นี้ข้อใดไม่มีเทสต์ที่ชื่ออ้างรหัส ยังไม่ได้ merge หรือ deploy ไม่มีโค้ดของแอปเปลี่ยน ไม่เจอบั๊กจริงจากเทสต์ชุดนี้

สิ่งที่ E2E แต่ละเรื่องทำ (ทุกขั้นเป็นปุ่มที่คนกดบนหน้าจริง ยกเว้นการสร้าง Part พร้อมสต็อกที่ใช้ API ตามที่ตั๋ว 07 ทำไว้):

- เรื่องหลัก (AC-36): Receptionist เปิดงาน มอบหมาย krit ส่ง Quotation (ค่าแรง 800.00 กับ Part 2,500.00) และเชิญ Customer, Technician เป็นคนเดียวที่เริ่มตรวจได้และส่ง Quotation ไม่ได้, Customer อนุมัติใน Portal แล้วอนุมัติซ้ำผ่าน API ได้ 409, Technician Issue และกด ซ่อมเสร็จ แต่คืนเครื่องไม่ได้, Customer ที่มี User ได้ Notification และไม่เกิด Customer Contact Task, Receptionist รับเงิน 1,000.00 แล้ว 2,300.00 (ระหว่างนั้นจ่ายเกินถูกปฏิเสธและปุ่มคืนเครื่องยังไม่ขึ้น) แล้วคืนเครื่อง, Owner ไม่มีปุ่มเหลือ, Customer เห็นคืนเครื่องแล้วและ Status History ครบหกรายการตามลำดับ โดยไม่เห็นเรื่องเงิน
- Quotation เพิ่มเติม (AC-26, AC-18): ระหว่าง IN_PROGRESS และ Issue แล้ว ส่งใบเพิ่ม 500.00 งานเป็นรออนุมัติ ยอดค้างยังเป็น 3,300.00 Customer ปฏิเสธใน Portal งานกลับ กำลังซ่อม (ไม่ใช่ กำลังตรวจ) ยอดค้างเท่าเดิม แล้ว Technician ปิดงานต่อได้
- ยกเลิกหลังเบิกบางส่วน (AC-33, AC-34, AC-35): Quotation 6,700.00 (Screen สอง Battery หนึ่ง) รับมัดจำ 1,000.00 Issue Screen หนึ่งชิ้น Technician ไม่มีปุ่มยกเลิก Receptionist ยกเลิกพร้อมเหตุผล ยอดที่คิดจริงคือ 2,500.00 (ไม่คิดค่าแรงและของที่ไม่ได้เบิก) ค้าง 1,500.00 ของที่ไม่ได้ Issue กลับเป็น Available ในหน้า Parts จ่ายอีก 1,500.00 แล้วคืนเครื่องได้
- Customer เปิดงานของคนอื่น (AC-04): หน้าตอบ ไม่พบงานซ่อมนี้ API อ่านและตอบ Quotation ได้ 404 body เดียวกับ id ที่ไม่มี route ของพนักงานได้ 403 Quotation ของ A ยังรอคำตอบ (เรื่องนี้มีใน `portal.spec.ts` แล้วบางส่วน เรื่องนี้เพิ่มการตอบและ route ของพนักงานตรง ๆ และใช้ Customer สองคนที่เชิญผ่านปุ่ม)

การรันซ้ำ 3 รอบ (unit, integration กับฐาน `repairflow_s12`, API e2e, Playwright ทั้งชุด): ผ่านทุกรอบ ไม่เจอเทสต์ที่ flaky integration ใช้ `--testTimeout 60000 --hookTimeout 60000` มาตั้งแต่รอบแรก จึงไม่รู้ว่าค่าเริ่มต้นจะล้มหรือไม่ เจอ 2 อย่างที่ไม่ใช่เทสต์ล้ม (1) Playwright เริ่ม API ไม่ขึ้น (`Process from config.webServer was not able to start`) ในความพยายามแรกของทุกรอบที่รันต่อจากรอบก่อนทันที รอ 15 วินาทีแล้วรันใหม่ผ่านทุกครั้ง (ลองแยกแล้วเป็นแบบสลับ ผ่านแล้วล้ม ไม่มีพอร์ตค้าง ไม่รู้สาเหตุ) (2) `pnpm build` ล้มครั้งแรกด้วย SecurityFatalError ของ Next.js ตามที่รู้ไว้ รันซ้ำผ่าน ไม่ได้รัน `next upgrade` Next.js แจ้งว่าเวอร์ชันนี้มีช่องโหว่ที่ประกาศแล้ว ควรให้เจ้าของโปรเจกต์ตัดสินเรื่องอัปเกรด

จุดที่ตรวจแล้วแก้สิ่งที่ AI เสนอ:

- รอบแรกที่รัน สองเรื่องล้มเพราะสมมติผิดว่า Status History เรียงเก่าไปใหม่ (หน้าจอเรียงใหม่สุดก่อน) แก้ที่เทสต์ ไม่ใช่ที่หน้า
- E2E ออกแบบให้ผ่านได้ทันทีจึงต้องตรวจว่าไม่ผ่านเพราะหลวม: การเทียบ Status History ใช้ regex ปิดท้ายและเทียบทั้งรายการ (ล้มจริงในรอบแรกเมื่อลำดับผิด) ค่าเงินเทียบเป็นข้อความตัวเลขเต็ม ไม่ใช่แค่มีคำ และ Issue ตรวจจากตาราง Parts (needed, reserved, queued, issued) ไม่ใช่แค่ข้อความ
- ลำดับ red-green ของ AC-36: เขียน `ac-coverage.spec.ts` ก่อนและเห็นล้มข้อเดียวคือ AC-36 (ข้ออื่นมีเทสต์ครบจากตั๋ว 02 ถึง 11) แล้วจึงเขียน E2E ส่วน E2E เองเขียนและรันพร้อมกัน เพราะ `pnpm install` ใน worktree ใช้เวลาเกือบ 9 นาที
- สิ่งที่เทสต์ทำให้เห็นแต่ไม่แก้: ไม่มี ไม่เจอบั๊ก

ตาราง AC ของ Sprint 4 กับเทสต์ที่ชื่ออ้างรหัส (ทุกข้อมีอย่างน้อยหนึ่งระดับ ไม่มี AC ที่ไม่มีเทสต์ และ `ac-coverage.spec.ts` ตรวจให้ทุกครั้งที่รัน `pnpm test`) ชื่อย่อจากชื่อจริงใน describe, it และ test:

| AC | ระดับ | เทสต์ที่ชื่ออ้างรหัส |
|---|---|---|
| AC-06 (ส่วน Approval และ Payment) | Integration, E2E | `approvals`: the Idempotency-Key of an Approval, `payments`: Idempotency-Key, `portal`: the Customer's own answer, `failure-table`: row 3, `quotations.spec`, `payments.spec`, `portal.spec` (ส่ง key เดิมซ้ำ) |
| AC-11 | Integration, E2E | `quotations`: sending a Quotation, what is kept of each line, `full-workflow`: a Work Order goes from RECEIVED to DELIVERED |
| AC-12 | Integration, E2E | `quotations`: a new version, `approvals`: a Quotation that cannot be answered, `quotations.spec`: a new version replaces the old |
| AC-13 | Integration, E2E | `approvals`: a Staff-recorded Approval, `portal`: the Customer's own answer, `full-workflow`: a Customer who opens another Customer's job |
| AC-14 | Integration | `approvals`: an error part way through |
| AC-15 | Integration, E2E | `approvals`: a Staff-recorded Approval, `quotations.spec`: a new version replaces the old, `full-workflow`: a Work Order goes from RECEIVED to DELIVERED |
| AC-16 (ส่วนที่เหลือ: การจองจาก Approval) | Integration | `approvals`: Parts that are short, `portal`: waits for the Parts that are short, `failure-table`: row 5 |
| AC-17 | Integration, E2E | `approvals`: a Quotation that cannot be answered, `full-workflow`: a Work Order goes from RECEIVED to DELIVERED |
| AC-18 | Integration, E2E | `approvals`: a rejection, `portal`: rejects, and the first Quotation goes back, `quotations.spec`, `full-workflow`: an extra Quotation that the Customer rejects |
| AC-26 | Integration, E2E | `approvals`: a rejection (AC-18, AC-26), `full-workflow`: an extra Quotation that the Customer rejects |
| AC-27 | Integration, E2E | `completed-notice`: telling the Customer that the repair is done, `payments.spec`: the Receptionist takes two Payments, `full-workflow`: a Work Order goes from RECEIVED to DELIVERED |
| AC-28 | Integration, E2E | `completed-notice`: closing a Task, finding the Work Orders that still need a call, `payments.spec`: the Receptionist takes two Payments |
| AC-29 | Integration, E2E | `payments`: paying and taking the Device back, `payments.spec`, `full-workflow`: a Work Order goes from RECEIVED to DELIVERED, a job cancelled after part of it was issued |
| AC-30 | Integration, E2E | `payments`: an additional Quotation, `payments.spec`: a cancelled job paid more than it is charged, `full-workflow` สามเรื่อง |
| AC-31 | Integration, E2E | `payments`: paying and taking the Device back, is offered DELIVERED only with nothing owed, `payments.spec`, `full-workflow`: a Work Order goes from RECEIVED to DELIVERED |
| AC-32 | Integration, E2E | `payments`: refuses a DELIVERED Work Order, `portal`: keeps the whole Status History once it is DELIVERED, `full-workflow`: a Work Order goes from RECEIVED to DELIVERED |
| AC-33 | Integration, E2E | `work-orders`: AC-33 needs a reason to cancel, `full-workflow`: a job cancelled after part of it was issued |
| AC-35 | Integration, E2E | `payments`: a CANCELLED Work Order, `payments.spec` สองเรื่อง, `full-workflow`: a job cancelled after part of it was issued |
| AC-36 | E2E | `full-workflow`: a Work Order goes from RECEIVED to DELIVERED, each role doing its own part |

AC ที่ไม่มีเทสต์ที่ชื่ออ้างรหัส: ไม่มี ข้อที่มีเทสต์ระดับเดียวคือ AC-14 (ความล้มเหลวกลาง transaction ฉีดข้อผิดพลาดได้เฉพาะ integration), AC-06 และ AC-16 ซึ่งเป็น integration ตามตารางความล้มเหลว (ส่วน AC-06 ของ Approval และ Payment มี E2E ที่ส่ง key เดิมซ้ำใน `quotations.spec`, `payments.spec` และ `portal.spec` ซึ่งหลังรีวิวโค้ดชื่อเทสต์อ้างรหัส AC-06 แล้ว)

### แก้ตามรีวิวโค้ด (branch `s04/review-fixes`)

แก้แล้ว:

- เชิญ Customer ครั้งแรกพร้อมกันสองคำขอ: เดิมทั้งคู่อ่านไม่เจอ User แล้วต่างก็ insert ตัวที่สองชน `UNIQUE (shop_id, customer_id)` และ `insert()` รายงานเป็น `LOGIN_ID_TAKEN` พร้อมข้อความผิด (จำลองซ้ำได้จริง: 6 คำขอพร้อมกัน ได้ 201 สองและ 409 สี่) แก้โดย `CustomersService.issueAccessLink` ล็อกแถว Customer (`FOR NO KEY UPDATE`) ก่อนอ่าน คำขอหลังจึงเจอ User INVITED ของคำขอแรกและออกลิงก์ใหม่ ลิงก์เดิมใช้ไม่ได้ มีเทสต์ concurrent ใน `customer-access.integration-spec.ts` ที่เห็นล้มก่อนแก้ ไม่เลือกวิธีแยกชื่อ constraint เพราะตอนชนทั้ง `login_id` และ `customer_id` Postgres รายงานตัวใดตัวหนึ่ง จึงไม่แน่นอน
- `canAnswer` ของ Portal หลัง approve/reject: อ่านสถานะ Work Order ใหม่หลังตอบก่อนสร้างผลลัพธ์ แต่ไม่มีเทสต์ที่เห็นความต่าง เพราะ Work Order มี Quotation ที่ SENT ได้ใบเดียวและใบนั้นเพิ่งถูกตอบ `canAnswer` จึงเป็น false ทุกใบไม่ว่าสถานะที่อ่านไว้เป็นอะไร เป็นความเสี่ยงแฝงที่แก้ไว้ก่อน
- Idempotency-Key หลัง 4xx: ไม่ใช่ปัญหา `IdempotencyService.run` เขียน key และคำตอบใน transaction ของคำขอ error จึง rollback แล้ว key หายไปด้วย (ไม่เก็บคำตอบที่ล้มเหลว) เพิ่มเทสต์ integration ว่าส่ง key เดิมหลัง 409 แล้วทำงานใหม่ได้ ใน `approvals`, `portal` และ `issue` (ของ Payment และ Receipt มีอยู่แล้ว) ไม่แก้โค้ดฝั่งเว็บหรือ API
- ชื่อเทสต์ E2E ของ AC-06 ใน `quotations.spec`, `payments.spec`, `portal.spec` อ้างรหัสแล้ว และตาราง AC ข้างบนปรับแล้ว (`parts-in-work.spec` ที่ส่ง key เดิมซ้ำเหมือนกันอยู่ใน Sprint 3 ไม่ได้แตะ)
- ซ้ำซ้อน: `CHANNEL_TEXT` และตัวเลือกช่องทางของ Shop อยู่ที่ `lib/labels.ts` ที่เดียว, `canViewOwnQuotations` ใช้ `canUsePortal` ของ work-orders.policy (quotations เรียก work-orders อยู่แล้ว depcruise ผ่าน), `canInviteCustomers` ย้ายไป `customers.policy.ts` และตรวจที่ `CustomersService` ที่เดียว (`UsersService.issueCustomerLink` ไม่ตรวจซ้ำ ผู้เรียกต้องตรวจและล็อก Customer), `eventType` ของ Contact Task เป็น enum `contactTaskEventSchema` ใน contracts และคอลัมน์ Drizzle ใช้ชนิดเดียวกัน, เว็บใช้ type `InvitedUser` จาก contracts, เว้นบรรทัดใน `completion-notice.ts`, เพิ่ม Customer Portal (Portal) ใน `GLOSSARY.md`

ไม่ได้ทำ: แยก `work-orders.service.ts`, รวม component Quotation ของ Portal กับของพนักงาน, ย้าย NotificationList และไม่แตะตรรกะสิทธิ์ฝั่งเว็บ ตามที่สั่ง

Merge ใน [PR #13](https://github.com/JarYin/RepairFlow/pull/13) และ deploy สำเร็จเมื่อ 28 ธ.ค. 2569 ([ผล deploy](https://github.com/JarYin/RepairFlow/actions/runs/52328229059))
