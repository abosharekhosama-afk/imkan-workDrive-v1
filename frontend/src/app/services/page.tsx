import type { Metadata } from "next";
import { PublicPageView } from "../../components/public/public-page";
import { PAGES } from "../../components/public/content";
export const metadata: Metadata = { title: `${PAGES.en["services"].title} — IMKAN WorkDrive`, description: PAGES.en["services"].sub };
export default function Page() { return <PublicPageView slug="services" />; }
