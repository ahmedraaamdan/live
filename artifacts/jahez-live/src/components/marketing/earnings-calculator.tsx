import { useId, useState } from "react";
import { Calculator, Clock3, Wallet } from "lucide-react";
import "./earnings-calculator.css";

/** Matches the app: the platform keeps 10%, payouts open 24 hours after the class, the lowest paid price is 50 EGP. */
const FEE_PERCENT = 10;
const MIN_PRICE = 50;
const HOLD_HOURS = 24;

const egp = (value: number) => `${Math.round(value).toLocaleString("ar-EG")} ج.م`;

/** A teacher sets a price and a class size and sees what they keep, so the fee is never a surprise. */
export function EarningsCalculator() {
  const [price, setPrice] = useState(100);
  const [students, setStudents] = useState(15);
  const priceId = useId();
  const studentsId = useId();
  const gross = price * students;
  const fee = (gross * FEE_PERCENT) / 100;
  const net = gross - fee;

  return (
    <div className="earnings-calc" data-testid="earnings-calculator">
      <div className="earnings-calc-inputs">
        <h3><Calculator size={22} aria-hidden="true" /> احسب دخلك من حصة واحدة</h3>
        <label htmlFor={priceId}>
          <span>سعر الحصة للطالب</span>
          <output htmlFor={priceId}>{egp(price)}</output>
        </label>
        <input id={priceId} type="range" min={MIN_PRICE} max={500} step={10} value={price}
          onChange={(e) => setPrice(Number(e.target.value))} />
        <label htmlFor={studentsId}>
          <span>عدد الطلاب في الحصة</span>
          <output htmlFor={studentsId}>{students.toLocaleString("ar-EG")} طالب</output>
        </label>
        <input id={studentsId} type="range" min={1} max={25} step={1} value={students}
          onChange={(e) => setStudents(Number(e.target.value))} />
        <p className="earnings-calc-hint">أقل سعر للحصة المدفوعة {egp(MIN_PRICE)}، ويمكنك أيضًا تقديم حصص مجانية.</p>
      </div>
      <div className="earnings-calc-result" aria-live="polite">
        <span className="earnings-calc-label"><Wallet size={18} aria-hidden="true" /> يصل إلى محفظتك</span>
        <strong>{egp(net)}</strong>
        <dl>
          <div><dt>إجمالي ما يدفعه الطلاب</dt><dd>{egp(gross)}</dd></div>
          <div><dt>عمولة المنصة ({FEE_PERCENT.toLocaleString("ar-EG")}٪)</dt><dd>− {egp(fee)}</dd></div>
        </dl>
        <p><Clock3 size={16} aria-hidden="true" /> يصبح المبلغ متاحًا للسحب بعد {HOLD_HOURS.toLocaleString("ar-EG")} ساعة من انتهاء الحصة، وهي مهلة مراجعة لحماية الطالب والمدرس.</p>
      </div>
    </div>
  );
}
