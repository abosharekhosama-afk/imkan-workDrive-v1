import type { Metadata } from "next";
import { IndexPageView } from "../../components/public/public-page";
export const metadata: Metadata = { title: "Products — IMKAN WorkDrive", description: "IMKAN WorkDrive products." };
export default function Page() { return <IndexPageView kind="products" />; }
