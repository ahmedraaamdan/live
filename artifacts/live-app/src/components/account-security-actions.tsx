import { useState } from 'react';
import { useLocation } from 'wouter';
import { useMutation } from '@tanstack/react-query';
import { KeyRound, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Banner, Button, Sheet, TextField, toast } from '@/ui';

/** Change password and delete account, at the bottom of «حسابي». */
export function AccountSecurityActions() {
  const [, navigate] = useLocation();
  const { signOut } = useSession();
  const [open, setOpen] = useState<'password' | 'delete' | null>(null);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const close = () => { setOpen(null); setCurrent(''); setNext(''); setConfirm(''); change.reset(); remove.reset(); };

  const change = useMutation({
    mutationFn: () => api('/me/password', { body: { current, next } }),
    onSuccess: () => { close(); toast('تغيّرت كلمة المرور، وخرجنا من أجهزتك الأخرى'); },
  });
  const remove = useMutation({
    mutationFn: () => api('/me/delete', { body: { password: current } }),
    onSuccess: async () => {
      await signOut().catch(() => undefined);
      navigate('/welcome', { replace: true });
      toast('حُذف حسابك');
    },
  });

  return (
    <>
      <div className="mb-4 grid gap-2 sm:grid-cols-2">
        <Button variant="outlined" onClick={() => setOpen('password')}><KeyRound /> تغيير كلمة المرور</Button>
        <Button variant="danger-text" onClick={() => setOpen('delete')}><Trash2 /> حذف الحساب</Button>
      </div>

      <Sheet open={open === 'password'} onOpenChange={(v) => { if (!v) close(); }} title="تغيير كلمة المرور"
        description="إن دخلت بجوجل أو فيسبوك ولم تضع كلمة مرور، استخدم «نسيت كلمة المرور» من صفحة الدخول."
        footer={<Button block loading={change.isPending} disabled={!current || next.length < 8} onClick={() => change.mutate()}>حفظ كلمة المرور</Button>}>
        <div className="grid gap-4">
          <TextField label="كلمة المرور الحالية" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <TextField label="كلمة المرور الجديدة" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} hint="8 أحرف على الأقل" />
          {change.isError && <Banner tone="error">{errorMessage(change.error)}</Banner>}
        </div>
      </Sheet>

      <Sheet open={open === 'delete'} onOpenChange={(v) => { if (!v) close(); }} title="حذف الحساب نهائيًا؟"
        description="تُحذف بياناتك الشخصية ولا يمكن استرجاع الحساب. تبقى سجلات المدفوعات لأن القانون يلزمنا بها. لا يمكن الحذف وعندك حصة مدفوعة قادمة أو رصيد لم يُسحب."
        footer={<>
          <Button variant="danger" block loading={remove.isPending} disabled={!current || confirm.trim() !== 'حذف'} onClick={() => remove.mutate()}>حذف حسابي نهائيًا</Button>
          <Button variant="outlined" block onClick={close}>تراجع</Button>
        </>}>
        <div className="grid gap-4">
          <TextField label="كلمة المرور" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          <TextField label="اكتب كلمة «حذف» للتأكيد" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          {remove.isError && <Banner tone="error">{errorMessage(remove.error)}</Banner>}
        </div>
      </Sheet>
    </>
  );
}
