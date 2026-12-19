import type { Metadata } from "next";
import { IndexPageView } from "../../components/public/public-page";
export const metadata: Metadata = { title: "Solutions — IMKAN WorkDrive", description: "IMKAN WorkDrive solutions." };
export default function Page() { return <IndexPageView kind="solutions" />; }
