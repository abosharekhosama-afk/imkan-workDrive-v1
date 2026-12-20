'use client';

/**
 * Univer is DISABLED by owner decision (2026-12-20) — IMKAN Office
 * (Writer/Sheet/Show) is the adopted editor. The Univer implementation is
 * retained in the repo (src/components/univer/*, src/lib/univer*,
 * imkan-to-univer, @univerjs/* deps) but must not be reachable: this route
 * is only a redirect stub for legacy links, sending them to the matching
 * IMKAN editor. Do not re-wire an editor here without a new owner decision.
 */

import { useEffect } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useLocale } from '@/components/locale-provider';

export default function UniverDisabledRedirectPage() {
  const { locale } = useLocale();
  const ar = locale === 'ar';
  const params = useParams<{ fileId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    const kind = searchParams.get('kind');
    const segment = kind === 'sheet' || kind === 'show' || kind === 'writer' ? kind : 'writer';
    const templateId = searchParams.get('templateId');
    const query = templateId ? `?templateId=${encodeURIComponent(templateId)}` : '';
    router.replace(`/office/${segment}/${encodeURIComponent(params.fileId)}${query}`);
  }, [params.fileId, router, searchParams]);

  return (
    <div
      dir={ar ? 'rtl' : 'ltr'}
      style={{
        display: 'flex',
        height: '100dvh',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#eceff3',
        color: '#5f6b7a',
        fontSize: 13,
      }}
    >
      {ar ? 'جارٍ فتح الملف في IMKAN Office…' : 'Opening in IMKAN Office…'}
    </div>
  );
}
