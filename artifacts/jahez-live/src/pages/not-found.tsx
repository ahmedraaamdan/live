import { Link } from 'wouter';
import { Compass, House } from 'lucide-react';
import { Header } from '@/components/marketing/header';
import { Footer } from '@/components/marketing/footer';

export default function NotFound() {
  return (
    <div className="app-shell" dir="rtl">
      <Header />
      <main className="not-found-shell not-found-shell-framed fade-up">
        <span className="not-found-icon"><Compass size={26} /></span>
        <p className="not-found-eyebrow">404</p>
        <h1 className="not-found-title">هذه الصفحة غير موجودة</h1>
        <p className="not-found-copy">قد يكون الرابط قد تغيّر أو لم تعد الصفحة متاحة. يمكنك متابعة التصفح من الرئيسية.</p>
        <Link href="/" className="button-primary" data-testid="link-notfound-home">
          <House size={16} /> العودة إلى الرئيسية
        </Link>
      </main>
      <Footer />
    </div>
  );
}
