// Adds an optional WhatsApp number to Athar (stored in Clerk unsafeMetadata, no DB change).
// Fails the build if any anchor is missing, so the previous deployment stays live.
import fs from "node:fs";
import path from "node:path";

const root = process.argv[2] || ".";
const edit = (file, from, to) => {
  const p = path.join(root, file);
  const s = fs.readFileSync(p, "utf8");
  if (s.split(from).length !== 2) throw new Error(`phone-patch: anchor not unique/missing in ${file}: ${from.slice(0, 50)}`);
  fs.writeFileSync(p, s.replace(from, () => to));
};

// 1. API: admin users list returns the number.
edit("artifacts/api-server/src/routes/admin.ts",
  "shared: shares.some(row => row.userId === user.id) };",
  "shared: shares.some(row => row.userId === user.id),\n      whatsapp: typeof (user.unsafeMetadata as Record<string, unknown> | null)?.whatsapp === \"string\" ? String((user.unsafeMetadata as Record<string, unknown>).whatsapp) : \"\" };");

// 2. Admin panel: show number with a WhatsApp link.
edit("artifacts/athar-students/src/admin/AdminPage.tsx",
  `<span dir="ltr" className="adm-email">{u.email || '—'}</span>`,
  `<span dir="ltr" className="adm-email">{u.email || '—'}</span>
              {(u as unknown as { whatsapp?: string }).whatsapp
                ? <a href={\`https://wa.me/\${(u as unknown as { whatsapp?: string }).whatsapp}\`} target="_blank" rel="noopener noreferrer" dir="ltr" style={{ color: '#16a34a', fontWeight: 700, fontSize: 13 }}>واتساب: +{(u as unknown as { whatsapp?: string }).whatsapp} · تواصل</a>
                : <span style={{ fontSize: 12, opacity: 0.55 }}>لم يضف رقم واتساب</span>}`);

// 3. Student UI: prompt + profile card.
const app = "artifacts/athar-students/src/App.tsx";
edit(app, "<Shell>{showModuleContent &&", "<Shell><PhoneCard/>{showModuleContent &&");
edit(app, `<div className="profile-layout">`, `<PhoneCard always/><div className="profile-layout">`);
edit(app, "function LoadingPanel(", `function normalizeWhatsapp(raw: string): string | null {
  const ar = '٠١٢٣٤٥٦٧٨٩';
  let d = raw.replace(/[٠-٩]/g, c => String(ar.indexOf(c))).replace(/[^\\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (/^01\\d{9}$/.test(d)) d = '20' + d.slice(1);
  else if (/^1\\d{9}$/.test(d)) d = '20' + d;
  if (!/^\\d{8,15}$/.test(d)) return null;
  if (d.startsWith('20') && !/^201[0125]\\d{8}$/.test(d)) return null;
  return d;
}

function PhoneCard({ always = false }: { always?: boolean }) {
  const { isLoaded, user } = useUser();
  const [value, setValue] = useState('');
  const [agree, setAgree] = useState(true);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem('athar-phone-skip') === '1'; } catch { return false; } });
  if (!isLoaded || !user) return null;
  const meta = (user.unsafeMetadata || {}) as Record<string, unknown>;
  const saved = typeof meta.whatsapp === 'string' ? meta.whatsapp : '';
  if (!always && (saved || hidden)) return null;
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const n = normalizeWhatsapp(value);
    if (!n) { setMsg('اكتب رقم واتساب صحيح، مثال: 01012345678'); return; }
    if (!agree) { setMsg('لازم توافق إن الإدارة تتواصل معاك على واتساب'); return; }
    setBusy(true); setMsg('');
    try {
      await user.update({ unsafeMetadata: { ...meta, whatsapp: n, whatsappConsent: true } });
      setValue(''); setMsg('تم حفظ رقمك. شكرًا!');
    } catch { setMsg('تعذّر الحفظ، حاول مرة أخرى.'); }
    setBusy(false);
  };
  return <section dir="rtl" className="panel" style={{ margin: '12px 0', padding: 16, border: '1px solid #16a34a55', borderRadius: 14 }} data-testid="phone-card">
    <h3 style={{ margin: '0 0 6px' }}>رقم الواتساب</h3>
    <p style={{ margin: '0 0 10px', fontSize: 14, opacity: 0.85 }}>{saved ? <>رقمك الحالي: <b dir="ltr">+{saved}</b>. تقدر تغيّره من هنا.</> : 'اكتب رقم الواتساب بتاعك عشان إدارة أثر تتواصل معاك لو احتجت مساعدة أو في تحديثات تهمك. الرقم بيظهر للإدارة بس.'}</p>
    <form onSubmit={save} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <input dir="ltr" inputMode="tel" autoComplete="tel" value={value} onChange={e => setValue(e.target.value)} placeholder="01012345678" aria-label="رقم الواتساب" style={{ flex: '1 1 160px', minWidth: 0, padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: 16 }}/>
      <button className="button button-primary" type="submit" disabled={busy || !value.trim()}>{saved ? 'تحديث الرقم' : 'حفظ الرقم'}</button>
      {!always && <button className="button button-outline" type="button" onClick={() => { try { sessionStorage.setItem('athar-phone-skip', '1'); } catch {} setHidden(true); }}>لاحقًا</button>}
    </form>
    <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 10, fontSize: 13 }}><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)}/> أوافق إن إدارة أثر تتواصل معايا على واتساب على الرقم ده.</label>
    {msg && <p role="status" style={{ margin: '8px 0 0', fontSize: 13 }}>{msg}</p>}
  </section>;
}

function LoadingPanel(`);
edit(app, "<ClerkCacheReset/><Suspense", "<ClerkCacheReset/><WaFab/><Suspense");
edit(app, "function LoadingPanel(", `function WaFab() {
  return <a href="https://wa.me/201016122699" target="_blank" rel="noopener noreferrer" aria-label="كلمني على واتساب" data-testid="wa-fab" dir="rtl" style={{ position: 'fixed', right: 14, bottom: 84, zIndex: 60, display: 'flex', alignItems: 'center', gap: 8, background: '#16a34a', color: '#fff', padding: '11px 16px', borderRadius: 999, fontWeight: 700, fontSize: 15, textDecoration: 'none', boxShadow: '0 6px 18px rgba(0,0,0,.25)' }}>
    <span aria-hidden="true">💬</span> كلمني على واتساب</a>;
}

function LoadingPanel(`);
console.log("phone-patch: applied");
