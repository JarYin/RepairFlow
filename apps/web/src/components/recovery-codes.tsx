export function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <div className="space-y-2">
      <p className="text-sm">
        เก็บ recovery codes เหล่านี้ไว้ในที่ปลอดภัย แต่ละรหัสใช้ได้ครั้งเดียว
        และ<strong>จะไม่แสดงอีก</strong> ถ้าลืมรหัสผ่าน ใช้รหัสพวกนี้กู้บัญชี
      </p>
      <ul
        aria-label="recovery codes"
        className="grid grid-cols-2 gap-1 rounded-md border border-neutral-300 p-3 font-mono text-sm dark:border-neutral-700"
      >
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
    </div>
  );
}
