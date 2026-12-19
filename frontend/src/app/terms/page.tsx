import type { Metadata } from "next";
import { LegalPage } from "../../components/public/legal";
export const metadata: Metadata = { title: "Terms of Service — IMKAN WorkDrive" };
export default function Page() { return <LegalPage kind="terms" />; }
