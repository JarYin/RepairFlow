# 06: หน้าคิว Part Request และการจัดลำดับ

**Blocked by:** 05

**Status:** ready-for-agent

- [ ] อ่านคิวที่ `QUEUED` แยกตาม Part พร้อมเลข Work Order และจำนวนที่ยังขาด เฉพาะ Owner
- [ ] Owner เลื่อนคำขอขึ้นหรือลงภายในคิวของ Part เดียวกัน มี Audit Log และไม่ชนกับการจัดสรรที่เกิดพร้อมกัน
- [ ] แท็บ Part Request queue ตาม [wireframe](../../../docs/wireframes/inventory.md)
- [ ] เทสต์: หลังเลื่อนลำดับ `RECEIPT` จัดสรรตามลำดับใหม่
- [ ] เทสต์: สิทธิ์แบบ matrix และอีกร้านเข้าถึงไม่ได้
