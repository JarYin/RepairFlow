# 14: สถานะ Subscription ในหน้า Platform Admin

**Blocked by:** 09, 10

**Status:** ready-for-human

แยกจากตั๋ว 08 เพื่อให้ Platform Admin ไม่ต้องรอ billing เป็น `ready-for-human` เพราะเพิ่มสิทธิ์ให้ `app_platform`

- [ ] migration ให้ `app_platform` อ่าน `subscriptions` ได้ทุกแถวเฉพาะคอลัมน์ที่แสดง ไม่ให้สิทธิ์แก้ และไม่ให้อ่าน `subscription_events`
- [ ] เพิ่ม `subscriptions` ในรายการอนุญาตของเทสต์สิทธิ์จากตั๋ว 06 และเทสต์ว่าแก้ไม่ได้
- [ ] รายชื่อร้านแสดง Trial, ใช้งานอยู่ หรือหมดอายุ พร้อมวันสิ้นสุด และกรองตามสถานะได้
- [ ] เกณฑ์หมดอายุใช้กฎเดียวกับ `billing` ไม่เขียนซ้ำใน `platform`
- [ ] แก้ [ERD](../../../docs/erd.md#การแยกตาราง) ที่ให้ `app_platform` แก้ Subscription ได้ ให้ตรงกับที่ทำ
- [ ] เทสต์: ทั้งสามสถานะ และร้านที่ทั้งหมดอายุและถูกระงับ
- [ ] merge และ deploy

## Comments
