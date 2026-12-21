import type { ReactNode } from "react";
import { PlatformShell } from "@/components/platform/platform-shell";
import "./platform.css";

export default function PlatformLayout({ children }: { children: ReactNode }) {
  return <PlatformShell>{children}</PlatformShell>;
}
