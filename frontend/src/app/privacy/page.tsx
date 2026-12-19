import type { Metadata } from "next";
import { LegalPage } from "../../components/public/legal";
export const metadata: Metadata = { title: "Privacy Policy — IMKAN WorkDrive" };
export default function Page() { return <LegalPage kind="privacy" />; }
