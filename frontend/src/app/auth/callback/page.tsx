"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AuthShell } from "../../../components/auth/auth-shell";
import { useLocale } from "../../../components/locale-provider";
import { redeemOAuthResume, saveSession } from "../../../lib/api/auth";
import { readOAuthResumeToken } from "../../../components/auth-gate-logic";

export default function AuthCallback() {
  const router = useRouter();
  const { label } = useLocale();
  useEffect(() => {
    // Single-use 90s resume code arrives in the URL fragment (never sent to
    // servers/logs); access/refresh tokens are exchanged over POST only.
    const code = readOAuthResumeToken(window.location.hash);
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (!code) {
      router.replace("/auth/login");
      return;
    }
    redeemOAuthResume(code)
      .then((result) => {
        saveSession(result);
        router.replace("/files");
      })
      .catch(() => router.replace("/auth/login"));
  }, [router]);
  return (
    <AuthShell title={label("auth.completing")}>
      <p className="wd-auth-sub">{label("auth.completing")}</p>
    </AuthShell>
  );
}
