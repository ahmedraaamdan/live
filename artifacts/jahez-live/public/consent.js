/**
 * Cookie consent for Google Analytics. index.html starts GA in Consent Mode
 * with analytics storage denied; this bar asks once and remembers the answer.
 * Plain script, no framework, so it works on every prerendered page.
 */
(function () {
  var KEY = 'gahez-consent';
  var stored = null;
  try { stored = localStorage.getItem(KEY); } catch (e) { return; }
  if (stored === 'granted' || stored === 'denied') return;

  function choose(value) {
    try { localStorage.setItem(KEY, value); } catch (e) { /* private mode */ }
    if (typeof window.gtag === 'function') window.gtag('consent', 'update', { analytics_storage: value });
    bar.remove();
  }

  var bar = document.createElement('div');
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'ملفات تعريف الارتباط');
  bar.dir = 'rtl';
  bar.style.cssText = 'position:fixed;inset-inline:12px;bottom:12px;z-index:2147482000;max-width:560px;margin-inline:auto;display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;padding:14px 16px;border:2px solid #0f172a;border-radius:16px;background:#fff;color:#0f172a;box-shadow:3px 4px 0 #0f172a;font-family:inherit;font-size:14px;line-height:1.7;';
  var text = document.createElement('p');
  text.style.cssText = 'margin:0;flex:1 1 260px;';
  text.innerHTML = 'نستخدم Google Analytics لنعرف كيف يُستخدم الموقع ونحسّنه، فقط إذا وافقت. <a href="/privacy" style="color:#e11d48;font-weight:700">سياسة الخصوصية</a>';
  var actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:8px;';
  function button(label, value, primary) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.style.cssText = 'min-height:40px;padding:0 16px;border-radius:12px;border:2px solid #0f172a;font-family:inherit;font-size:14px;font-weight:700;cursor:pointer;' + (primary ? 'background:#e11d48;color:#fff;' : 'background:#fff;color:#0f172a;');
    b.addEventListener('click', function () { choose(value); });
    return b;
  }
  actions.append(button('موافق', 'granted', true), button('رفض', 'denied', false));
  bar.append(text, actions);
  function mount() { document.body.append(bar); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
