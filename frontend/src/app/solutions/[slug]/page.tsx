import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicPageView } from "../../../components/public/public-page";
import { PAGES } from "../../../components/public/content";
const SLUGS = ['teams', 'operations', 'external-sharing', 'developers'];
export function generateStaticParams() { return SLUGS.map((slug) => ({ slug })); }
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const page = PAGES.en[slug];
  return page ? { title: `${page.title} — IMKAN WorkDrive`, description: page.sub } : {};
}
export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!SLUGS.includes(slug)) notFound();
  return <PublicPageView slug={slug} />;
}
