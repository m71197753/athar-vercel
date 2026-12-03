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
  return <a href="https://wa.me/201016122699" target="_blank" rel="noopener noreferrer" aria-label="كلمني على واتساب" title="كلمني على واتساب" data-testid="wa-fab" style={{ position: 'fixed', right: 0, bottom: 150, zIndex: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, background: '#16a34a', color: '#fff', borderRadius: '17px 0 0 17px', fontSize: 17, textDecoration: 'none', opacity: 0.92, boxShadow: '-2px 2px 8px rgba(0,0,0,.22)' }}>
    <span aria-hidden="true">💬</span></a>;
}

function LoadingPanel(`);

// 4. Permission check: tolerate brief network drops (retry quietly, keep the page on refetch errors).
edit(app, "const access = useGetPlatformAccess({ query: { queryKey: getGetPlatformAccessQueryKey(), enabled: Boolean(isLoaded && isSignedIn), retry: false",
  "const access = useGetPlatformAccess({ query: { queryKey: getGetPlatformAccessQueryKey(), enabled: Boolean(isLoaded && isSignedIn), retry: (n: number, e: unknown) => (e as { status?: number } | null)?.status !== 403 && n < 5, retryDelay: (n: number) => Math.min(1000 * 2 ** n, 8000), refetchOnReconnect: true");
edit(app, '  if (access.isError) return <div dir="rtl" className="page-wrap">',
  '  if (access.isError && (!access.data || access.error.status === 403)) return <div dir="rtl" className="page-wrap">');

// 5. Languages: bigger, clearer fonts and no sideways movement.
const LANG_CSS = ".ls-head-title{font-size:14px !important;}\n.ls-heading p{font-size:14px !important;}\n.ls-eyebrow{font-size:12px !important;}\n.ls-level{font-size:12px !important;}\n.ls-language-select{font-size:12px !important;}\n.ls-language-select select{font-size:12px !important;}\n.ls-voice-heading p{font-size:12px !important;}\n.ls-voice-controls label{font-size:12px !important;}\n.ls-voice-controls select{font-size:14px !important;}\n.ls-voice-language{font-size:12px !important;}\n.ls-voice-consent{font-size:12px !important;}\n.ls-voice-empty{font-size:12px !important;}\n.ls-voice-turn p{font-size:14px !important;}\n.ls-voice-turn b{font-size:12px !important;}\n.ls-voice-wait{font-size:12px !important;}\n.ls-voice-form textarea{font-size:14px !important;}\n.ls-voice-note,.ls-voice-error{font-size:12px !important;}\n.ls-voice-foot{font-size:12px !important;}\n.ls-voice-reset{font-size:12px !important;}\n.ls-progress-top{font-size:12px !important;}\n.ls-progress-top strong{font-size:14px !important;}\n.ls-q-meta{font-size:12px !important;}\n.ls-instruction{font-size:14px !important;}\n.ls-option-key{font-size:14px !important;}\n.ls-token{font-size:14px !important;}\n.ls-icon-button{font-size:12px !important;}\n.ls-audio-practice-copy b{font-size:14px !important;}\n.ls-audio-practice-copy span{font-size:12px !important;}\n.ls-audio-speed{font-size:12px !important;}\n.ls-audio-speed select{font-size:12px !important;}\n.ls-speech-hint{font-size:12px !important;}\n.ls-pronunciation-score-heading{font-size:12px !important;}\n.ls-pronunciation-score small{font-size:12px !important;}\n.ls-speech-duration > div{font-size:12px !important;}\n.ls-speech-duration small{font-size:12px !important;}\n.ls-feedback{font-size:14px !important;}\n.ls-sentence-correction b{font-size:12px !important;}\n.ls-sentence-correction span{font-size:14px !important;}\n.ls-rewrite-button{font-size:12px !important;}\n.ls-primary,.ls-secondary{font-size:14px !important;}\n.ls-workspace-foot{font-size:12px !important;}\n.ls-aside-title h2{font-size:14px !important;}\n.ls-stat span{font-size:12px !important;}\n.ls-review-row b{font-size:14px !important;}\n.ls-review-row span{font-size:12px !important;}\n.ls-privacy{font-size:12px !important;}\n.ls-state{font-size:14px !important;}\n.ls-result p{font-size:14px !important;}\n.ls-explanations h3{font-size:14px !important;}\n.ls-explanation b{font-size:14px !important;}\n.ls-explanation p{font-size:12px !important;}\n.ls-saved{font-size:12px !important;}\n.ls-error{font-size:12px !important;}\n.ls-companion-banner b{font-size:12px !important;}\n.ls-companion-banner span{font-size:12px !important;}\n.ls-streak-reminder{font-size:12px !important;}\n.ls-currency-row small{font-size:12px !important;}\n.ls-currency-icon{font-size:12px !important;}\n.ls-next-heart{font-size:12px !important;}\n.ls-streak-line{font-size:12px !important;}\n.ls-league-heading span{font-size:12px !important;}\n.ls-league-heading b{font-size:14px !important;}\n.ls-rank-summary{font-size:12px !important;}\n.ls-league-zones small{font-size:12px !important;}\n.ls-league-zones b{font-size:12px !important;}\n.ls-member-rank{font-size:12px !important;}\n.ls-member-name{font-size:12px !important;}\n.ls-member-row>b{font-size:12px !important;}\n.ls-virtual-pill{font-size:12px !important;}\n.ls-virtual-notice{font-size:12px !important;}\n.ls-freeze-title,.ls-settings-title{font-size:12px !important;}\n.ls-freeze-title span{font-size:12px !important;}\n.ls-freeze p{font-size:12px !important;}\n.ls-buy-freeze{font-size:12px !important;}\n.ls-setting-row{font-size:12px !important;}\n.ls-mutation-note{font-size:12px !important;}\n.ls-query-error{font-size:12px !important;}\n.ls-query-error button{font-size:12px !important;}\n.ls-earned{font-size:12px !important;}\n.ls-session-switch button{font-size:12px !important;}\n.ls-session-switch button small{font-size:12px !important;}\n.ls-journey-heading p{font-size:14px !important;}\n.ls-journey-select{font-size:12px !important;}\n.ls-journey-select select{font-size:12px !important;}\n.ls-journey-stat small{font-size:12px !important;}\n.ls-journey-unit-top>div>span{font-size:12px !important;}\n.ls-journey-progress>div:first-child{font-size:12px !important;}\n.ls-journey-resume b{font-size:12px !important;}\n.ls-journey-resume span{font-size:12px !important;}\n.ls-journey-resume-button,.ls-journey-secondary{font-size:12px !important;}\n.ls-journey-node-copy b{font-size:12px !important;}\n.ls-journey-node-copy small{font-size:12px !important;}\n.ls-journey-node-status{font-size:12px !important;}\n.ls-journey-empty p{font-size:12px !important;}\n.ls-journey-review b{font-size:12px !important;}\n.ls-journey-review small{font-size:12px !important;}\n.ls-journey-review-button{font-size:12px !important;}\n.ls-journey-private{font-size:12px !important;}\n.ls-exercise-top-stats>span{font-size:12px !important;}\n.ls-exercise-exit{font-size:12px !important;}\n.ls-match-meaning>span{font-size:12px !important;}\n.ls-match-option{font-size:14px !important;}\n.ls-journey-stat b{font-size:14px !important;}\n.gld-header-label{font-size:14px !important;}\n.gld-about-link{font-size:14px !important;}\n.gld-kicker{font-size:14px !important;}\n.gld-intro>p{font-size:14px !important;}\n.gld-art-caption{font-size:12px !important;}\n.gld-side-foot{font-size:12px !important;}\n.gld-step-label{font-size:14px !important;}\n.gld-question-index{font-size:12px !important;}\n.gld-hint{font-size:14px !important;}\n.gld-option-letter{font-size:14px !important;}\n.gld-answer-hint{font-size:12px !important;}\n.gld-next,.gld-save-link{font-size:14px !important;}\n.gld-quiz-foot{font-size:12px !important;}\n.gld-score span{font-size:12px !important;}\n.gld-result>p{font-size:12px !important;}\n.gld-restart{font-size:12px !important;}\n.gld-transfer-note,.gld-transfer-success,.gld-transfer-error{font-size:14px !important;}\n.gld-footer{font-size:12px !important;}\nhtml,body,#root{max-width:100%;overflow-x:clip;}\n.language-study,.ls-wrap,.ls-workspace,.ls-main-grid,.ls-aside,.ls-journey,.ls-journey-map,.ls-journey-node,.gld-layout,.gld-quiz{min-width:0;max-width:100%;box-sizing:border-box;}\n.language-study{overflow-x:clip;}\n.language-study *,.gld-layout *{overflow-wrap:break-word;}\n.language-study,.gld-layout{font-weight:500;}\n.ls-prompt,.gld-prompt{line-height:1.5;}\n";
for (const f of ["artifacts/athar-students/src/languages/study-ui/language-study.css", "artifacts/athar-students/src/languages/guest-language-demo.css"]) {
  fs.appendFileSync(path.join(root, f), "\n" + LANG_CSS + "\n");
}

// 6. External links: open in the phone's real browser (new tab), not inside the installed app or an in-app view.
const LINKS_JS = "(function(){var inApp=function(){var ua=navigator.userAgent;return (window.matchMedia&&window.matchMedia('(display-mode: standalone)').matches)||(navigator as any).standalone===true||ua.indexOf('; wv)')>-1||/FBAN|FBAV|Instagram|WhatsApp|Line|Telegram/i.test(ua);};document.addEventListener('click',function(e: any){if(e.defaultPrevented||e.button>0||e.metaKey||e.ctrlKey||e.shiftKey)return;var t=e.target;var a=t&&t.closest?t.closest('a[href]'):null;if(!a)return;var u;try{u=new URL(a.href,location.href);}catch(x){return;}if(u.protocol!=='http:'&&u.protocol!=='https:')return;if(u.origin===location.origin)return;e.preventDefault();var h=u.href;if(/Android/i.test(navigator.userAgent)&&inApp()){location.href='intent://'+u.host+u.pathname+u.search+'#Intent;scheme='+u.protocol.slice(0,-1)+';action=android.intent.action.VIEW;S.browser_fallback_url='+encodeURIComponent(h)+';end';}else{window.open(h,'_blank','noopener,noreferrer');}},true);})();";
fs.appendFileSync(path.join(root, "artifacts/athar-students/src/main.tsx"), "\n" + LINKS_JS + "\n");

console.log("phone-patch: applied");
