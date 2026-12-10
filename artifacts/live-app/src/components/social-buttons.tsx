import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { LoginResult } from '@workspace/live-core';
import { api, errorMessage } from '@/lib/api';
import { isNative } from '@/lib/platform';
import { Banner, Button, Card } from '@/ui';

type Provider = 'google' | 'facebook';
export type SocialResult =
  | { status: 'authenticated'; login: LoginResult }
  | { status: 'signup'; ticket: string; email: string; name: string }
  | { status: 'linked' };
const providers = [{ id: 'google', label: 'جوجل' }, { id: 'facebook', label: 'فيسبوك' }] as const;

export function SocialButtons({ mode, onComplete, linked }: {
  mode: 'login' | 'signup' | 'link';
  onComplete: (result: SocialResult) => void;
  linked?: Record<Provider, boolean>;
}) {
  const config = useQuery({ queryKey: ['auth-providers'], queryFn: () => api<Record<Provider, boolean>>('/auth/providers') });
  const attempt = useRef<AbortController | null>(null);
  const [pending, setPending] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => attempt.current?.abort(), []);

  async function connect(provider: Provider) {
    if (attempt.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    setPending(provider);
    setError(null);
    const native = isNative();
    let appCode: string | undefined;
    const onCode = (event: Event) => { appCode = (event as CustomEvent<string>).detail || undefined; };
    const popup = native ? null : window.open('about:blank', '_blank', 'popup,width=520,height=690');
    if (popup) popup.opener = null;
    try {
      if (!native && !popup) throw new Error('اسمح بفتح النوافذ المنبثقة وجرّب تاني.');
      // In the app the server releases the session only with a code that returns through gahezlive://.
      if (native) window.addEventListener('gl:social-code', onCode);
      const { url, ticket } = await api<{ url: string; ticket: string }>('/auth/social/start', { body: { provider, mode, client: native ? 'native' : 'web' }, signal });
      if (native) {
        const { Browser } = await import('@capacitor/browser');
        await Browser.open({ url });
      } else if (popup) {
        popup.location.replace(url);
      }

      const deadline = Date.now() + 10 * 60_000;
      while (!signal.aborted && Date.now() < deadline) {
        const result = await api<SocialResult | { status: 'pending' }>('/auth/social/complete', { body: { ticket, ...(appCode && { code: appCode }) }, signal });
        if (result.status !== 'pending') {
          if (native) {
            const { Browser } = await import('@capacitor/browser');
            void Browser.close().catch(() => undefined);
          }
          onComplete(result);
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 1800));
      }
      if (!signal.aborted) setError('انتهت مهلة الدخول. جرّب مرة تانية.');
    } catch (error) {
      if (!signal.aborted) setError(errorMessage(error));
    } finally {
      window.removeEventListener('gl:social-code', onCode);
      popup?.close();
      if (attempt.current === controller) {
        attempt.current = null;
        if (!signal.aborted) setPending(null);
      }
    }
  }

  return (
    <div className={mode === 'link' ? 'grid gap-3' : 'my-5 grid gap-3'}>
      <div className="grid gap-2 sm:grid-cols-2">
        {providers.map(({ id, label }) => (
          <Button key={id} variant="outlined" loading={pending === id}
            disabled={!config.data?.[id] || pending !== null || linked?.[id]}
            onClick={() => void connect(id)}>
            {linked?.[id] ? `${label} مرتبط` : mode === 'link' ? `ربط ${label}` : `متابعة بـ${label}`}
          </Button>
        ))}
      </div>
      {pending && <Button variant="text" size="sm" onClick={() => {
        attempt.current?.abort();
        attempt.current = null;
        setPending(null);
      }}>إلغاء المحاولة</Button>}
      {error && <Banner tone="error">{error}</Banner>}
      {config.isError && <Button variant="text" size="sm" onClick={() => void config.refetch()}>إعادة تحميل خيارات الدخول</Button>}
    </div>
  );
}

export function SocialAccounts() {
  const status = useQuery({ queryKey: ['me-social-accounts'], queryFn: () => api<Record<Provider, boolean>>('/me/social-accounts') });
  return (
    <Card className="mb-4 grid gap-3">
      <h2 className="text-title-lg">ربط حسابات الدخول</h2>
      <SocialButtons mode="link" linked={status.data} onComplete={() => void status.refetch()} />
    </Card>
  );
}
