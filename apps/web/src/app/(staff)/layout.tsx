import { StaffShell } from "./staff-shell";

export default function StaffLayout({ children }: LayoutProps<"/">) {
  return <StaffShell>{children}</StaffShell>;
}
