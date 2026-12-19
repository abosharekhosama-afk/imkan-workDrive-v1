import type { Metadata } from "next";
import { Landing } from "../components/public/landing";
export const metadata: Metadata = { title: "IMKAN WorkDrive — Team files in one workspace", description: "Team folders with real permissions, Writer, Sheet and Show, approvals, file collection and audited administration." };
export default function Home() { return <Landing />; }
