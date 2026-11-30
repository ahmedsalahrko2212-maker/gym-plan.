import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AZURE_REGIONS, GOALS, SELF_LEVELS, type AppInfo, type PlacementResult, type Profile, type SecretName, type SecretsStatus } from '../../shared/api';
import { useAuth } from '../lib/auth';
import { TUTOR_MODELS } from '../../shared/tutor';
import { bestVoice as pickVoice, micPermission, type MicState } from '../lib/audio';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import { bestVoice, loadVoices, microphones, recordTest, speak } from '../lib/audio';
import Icon from '../components/Icon';

export default function SettingsPage() {
  const { t, settings, update, error } = useApp();
  return (
    <div className="page">
      <header className="page-head">
        <h1>{t('settings.title')}</h1>
        <p className="muted">{t('settings.subtitle')}</p>
      </header>
      {error && <div className="alert alert-error">{t(`errors.${error}`)}</div>}

      <Account />

      <section className="card" data-testid="general">
        <h2 className="card-title">{t('settings.general')}</h2>
        <div className="form-row">
          <span className="label">{t('settings.language')}</span>
          <div className="seg" role="radiogroup">
            {(['ar', 'en'] as const).map((l) => (
              <button key={l} type="button" role="radio" aria-checked={settings.language === l} className={settings.language === l ? 'on' : ''} onClick={() => update({ language: l })} data-testid={`lang-${l}`}>
                {l === 'ar' ? 'العربية' : 'English'}
              </button>
            ))}
          </div>
        </div>
        <div className="form-row">
          <span className="label">{t('settings.theme')}</span>
          <div className="seg" role="radiogroup">
            {(['system', 'light', 'dark'] as const).map((th) => (
              <button key={th} type="button" role="radio" aria-checked={settings.theme === th} className={settings.theme === th ? 'on' : ''} onClick={() => update({ theme: th })} data-testid={`theme-${th}`}>
                {t(`settings.themes.${th}`)}
              </button>
            ))}
          </div>
        </div>
        <p className="hint">💾 {t('settings.autosave')}</p>
      </section>

      <AudioSettings />
      <Services />
      <Readiness />
      <Security />
      <About />
    </div>
  );
}

function AudioSettings() {
  const { t, settings, update } = useApp();
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [level, setLevel] = useState(0);
  const [left, setLeft] = useState(0);
  const [result, setResult] = useState<{ url: string; peak: number } | null>(null);
  const [err, setErr] = useState('');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const audio = useRef<HTMLAudioElement>(null);

  const refreshMics = () => microphones().then(setMics).catch(() => setMics([]));
  useEffect(() => { refreshMics(); loadVoices().then(setVoices); }, []);
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);

  const test = async () => {
    setErr(''); setResult(null);
    try {
      const r = await recordTest(settings.microphoneId, 3, setLevel, setLeft);
      setResult({ url: URL.createObjectURL(r.blob), peak: r.peak });
      refreshMics(); // device names appear after the first permission
    } catch (e) {
      const name = (e as DOMException).name;
      setErr(name === 'NotAllowedError' ? t('settings.micDenied') : name === 'NotFoundError' || name === 'OverconstrainedError' ? t('settings.noMic') : t('settings.micError', { e: (e as Error).message }));
      setLeft(0); setLevel(0);
    }
  };
  const voice = bestVoice(voices);

  return (
    <section className="card" data-testid="audio">
      <h2 className="card-title">{t('settings.audio')}</h2>
      <div className="form-row">
        <label className="label" htmlFor="mic">{t('settings.microphone')}</label>
        <select id="mic" value={settings.microphoneId} onChange={(e) => update({ microphoneId: e.target.value })} data-testid="mic-select">
          <option value="">{t('settings.defaultMic')}</option>
          {mics.map((m, i) => <option key={m.deviceId} value={m.deviceId}>{m.label || `Microphone ${i + 1}`}</option>)}
        </select>
      </div>
      <div className="sub-block">
        <strong>{t('settings.micTest')}</strong>
        <p className="muted small">{t('settings.micTestHint')}</p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={test} disabled={left > 0} data-testid="mic-record">
            <Icon name="mic" size={18} /> {left > 0 ? t('settings.recording', { s: left }) : t('settings.record')}
          </button>
          <div className="meter" aria-label={t('settings.level')} role="meter" aria-valuenow={level} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ inlineSize: `${level}%` }} />
          </div>
          {result && <button type="button" className="btn btn-ghost" onClick={() => audio.current?.play()} data-testid="mic-play"><Icon name="play" size={16} /> {t('settings.play')}</button>}
        </div>
        {result && <audio ref={audio} src={result.url} preload="auto" data-testid="mic-audio" />}
        {result && <div className={`alert ${result.peak >= 3 ? 'alert-ok' : 'alert-warn'}`} data-testid="mic-result">{result.peak >= 3 ? t('settings.micOk', { p: result.peak }) : t('settings.micQuiet')}</div>}
        {err && <div className="alert alert-error" data-testid="mic-error">{err}</div>}
      </div>
      <div className="sub-block">
        <strong>{t('settings.voiceTest')}</strong>
        <div className="row">
          <button type="button" className="btn btn-ghost" disabled={!voice} onClick={() => speak(t('settings.voiceSample'), settings.speechRate, voice)} data-testid="voice-test"><Icon name="speaker" size={18} /> {t('settings.speak')}</button>
          <label className="rate">{t('settings.rate')}
            <input type="range" min={0.6} max={1.2} step={0.05} value={settings.speechRate} onChange={(e) => update({ speechRate: Number(e.target.value) })} data-testid="rate" />
            <span dir="ltr">{settings.speechRate.toFixed(2)}×</span>
          </label>
        </div>
        <p className="muted small" data-testid="voice-name">{voice ? t('settings.voiceName', { v: voice.name }) : t('settings.noVoice')}</p>
      </div>
    </section>
  );
}

function Services() {
  const { t } = useApp();
  const [st, setSt] = useState<SecretsStatus | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { call(bridge().secrets.status()).then(setSt).catch((e: ApiError) => setErr(e.code)); }, []);
  if (!st) return null;
  const run = async (p: Promise<SecretsStatus>) => { setErr(''); try { setSt(await p); return true; } catch (e) { setErr((e as ApiError).code); return false; } };

  return (
    <section className="card" data-testid="services">
      <h2 className="card-title">{t('settings.services')}</h2>
      <p className="muted small">🔒 {t('settings.servicesHint')}</p>
      {!st.encryptionAvailable && <div className="alert alert-warn">{t('errors.encryption_unavailable')}</div>}
      <KeyRow name="anthropicApiKey" label={t('settings.claudeKey')} help={t('settings.claudeHelp')} url="https://console.anthropic.com/settings/keys" status={st.anthropicApiKey}
        onSave={(v) => run(call(bridge().secrets.set('anthropicApiKey', v)))} onClear={() => run(call(bridge().secrets.clear('anthropicApiKey')))} />
      <KeyRow name="azureSpeechKey" label={t('settings.azureKey')} help={t('settings.azureHelp')} url="https://portal.azure.com/#create/Microsoft.CognitiveServicesSpeechServices" status={st.azureSpeechKey}
        onSave={(v) => run(call(bridge().secrets.set('azureSpeechKey', v)))} onClear={() => run(call(bridge().secrets.clear('azureSpeechKey')))} />
      <ModelRow />
      <div className="form-row">
        <label className="label" htmlFor="region">{t('settings.region')}</label>
        <select id="region" value={st.azureRegion} onChange={(e) => run(call(bridge().secrets.setAzureRegion(e.target.value)))} dir="ltr" data-testid="region">
          {AZURE_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </div>
      {err && <div className="alert alert-error" data-testid="key-error">{t(`errors.${err}`)}</div>}
    </section>
  );
}

function KeyRow({ name, label, help, url, status, onSave, onClear }: {
  name: SecretName; label: string; help: string; url: string; status: { set: boolean; hint: string };
  onSave(v: string): Promise<boolean>; onClear(): Promise<boolean>;
}) {
  const { t } = useApp();
  const [v, setV] = useState('');
  return (
    <div className="key-row" data-testid={`key-${name}`}>
      <div className="key-head">
        <strong><Icon name="key" size={16} /> {label}</strong>
        {status.set && <span className="tag tag-done" data-testid={`key-${name}-saved`}>{t('settings.keySaved', { h: status.hint })}</span>}
      </div>
      <p className="muted small">{help} · <button type="button" className="link" onClick={() => bridge().app.openExternal(url)}>{t('settings.getKey')}</button></p>
      <form className="row" onSubmit={async (e) => { e.preventDefault(); if (await onSave(v)) setV(''); }}>
        <input type="password" dir="ltr" autoComplete="off" spellCheck={false} value={v} onChange={(e) => setV(e.target.value)} placeholder={t('settings.keyPlaceholder')} data-testid={`key-${name}-input`} />
        <button className="btn btn-primary" disabled={!v.trim()} data-testid={`key-${name}-save`}>{t('settings.save')}</button>
        {status.set && <button type="button" className="btn btn-ghost" onClick={onClear} data-testid={`key-${name}-clear`}>{t('settings.remove')}</button>}
      </form>
    </div>
  );
}

function About() {
  const { t } = useApp();
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => { call(bridge().app.info()).then(setInfo).catch(() => {}); }, []);
  if (!info) return null;
  return (
    <section className="card" data-testid="about">
      <h2 className="card-title">{t('settings.data')}</h2>
      <dl className="facts">
        <dt>{t('settings.version')}</dt><dd dir="ltr">{info.version} · Electron {info.electron} · {info.platform}-{info.arch}</dd>
        <dt>{t('settings.dataDir')}</dt><dd dir="ltr" className="mono" data-testid="data-dir">{info.dataDir}</dd>
        <dt>{t('settings.dbFile')}</dt><dd dir="ltr" className="mono">{info.dbFile}</dd>
      </dl>
      <button type="button" className="btn btn-ghost" onClick={() => bridge().app.openDataFolder()} data-testid="open-folder"><Icon name="folder" size={18} /> {t('settings.openFolder')}</button>
    </section>
  );
}

/** Profile: every field is saved as soon as it changes (no save button). */
function Account() {
  const { t, fmt, lang } = useApp();
  const { session, setSession } = useAuth();
  const [form, setForm] = useState(() => ({ name: session!.user.name, ...session!.profile }));
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const [placement, setPlacement] = useState<PlacementResult | null>(null);
  useEffect(() => { call(bridge().placement.result()).then((r) => setPlacement(r.result)).catch(() => {}); }, []);

  const save = async (patch: Partial<Profile> & { name?: string }) => {
    setErr(''); setSaved(false);
    try { setSession(await call(bridge().profile.update(patch))); setSaved(true); } catch (e) { setErr((e as ApiError).code); }
  };
  const date = new Date(`${session!.user.createdAt.replace(' ', 'T')}Z`).toLocaleDateString(lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });

  return (
    <section className="card" data-testid="account">
      <div className="row-between">
        <h2 className="card-title">{t('account.title')}</h2>
        {saved && <span className="tag tag-done" data-testid="account-saved">✓ {t('saved')}</span>}
      </div>
      <div className="account-head">
        <span className="avatar-lg">{form.name.trim()[0]?.toUpperCase()}</span>
        <div><strong>{session!.user.name}</strong><div className="muted small" dir="ltr">{session!.user.email}</div><div className="muted small">{t('account.memberSince', { d: date })}</div></div>
      </div>
      <div className="form-grid">
        <label className="field"><span>{t('account.name')}</span>
          <input value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} onBlur={() => form.name.trim() !== session!.user.name && save({ name: form.name })} data-testid="acc-name" /></label>
        <label className="field"><span>{t('account.goal')}</span>
          <select value={form.goal} onChange={(e) => { const goal = e.target.value as Profile['goal']; setForm({ ...form, goal }); save({ goal }); }} data-testid="acc-goal">
            {GOALS.map((g) => <option key={g} value={g}>{t(`account.goals.${g}`)}</option>)}
          </select></label>
        <label className="field"><span>{t('account.dailyMinutes')}</span>
          <select value={form.dailyMinutes} onChange={(e) => { const dailyMinutes = Number(e.target.value); setForm({ ...form, dailyMinutes }); save({ dailyMinutes }); }} data-testid="acc-minutes">
            {[20, 30, 45, 60, 90, 120].map((m) => <option key={m} value={m}>{fmt(m)}</option>)}
          </select></label>
        <label className="field"><span>{t('account.selfLevel')}</span>
          <select value={form.selfLevel} onChange={(e) => { const selfLevel = e.target.value as Profile['selfLevel']; setForm({ ...form, selfLevel }); save({ selfLevel }); }} data-testid="acc-self">
            {SELF_LEVELS.map((g) => <option key={g} value={g}>{t(`account.selfLevels.${g}`)}</option>)}
          </select></label>
        <label className="field span-2"><span>{t('account.field')}</span>
          <input value={form.field} maxLength={80} placeholder={t('account.fieldPlaceholder')} onChange={(e) => setForm({ ...form, field: e.target.value })} onBlur={() => form.field !== session!.profile.field && save({ field: form.field })} data-testid="acc-field" /></label>
      </div>
      {err && <div className="alert alert-error">{t(`errors.${err}`)}</div>}
      <div className="sub-block" data-testid="acc-placement">
        <strong>{t('account.placement')}: </strong>
        {placement ? <span>{placement.levelInfo[lang]} ({placement.levelInfo.cefr}) — {fmt(placement.score)}/{fmt(placement.maxScore)} · </span> : <span className="muted">{t('account.none')} · </span>}
        <Link to="/placement" className="link">{t('account.retake')}</Link>
      </div>
    </section>
  );
}

function Security() {
  const { t } = useApp();
  const { logout } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState({ current: '', next: '' });
  const [del, setDel] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const change = async (e: FormEvent) => {
    e.preventDefault(); setMsg(null);
    try { await call(bridge().auth.changePassword(pw.current, pw.next)); setPw({ current: '', next: '' }); setMsg({ ok: true, text: t('account.passwordChanged') }); } catch (err) { setMsg({ ok: false, text: t(`errors.${(err as ApiError).code}`) }); }
  };
  const remove = async (e: FormEvent) => {
    e.preventDefault(); setMsg(null);
    if (!window.confirm(t('account.deleteConfirm'))) return;
    try { await call(bridge().auth.deleteAccount(del)); await logout().catch(() => {}); nav('/'); } catch (err) { setMsg({ ok: false, text: t(`errors.${(err as ApiError).code}`) }); }
  };
  return (
    <section className="card" data-testid="security">
      <h2 className="card-title">🔒 {t('account.security')}</h2>
      <form className="row" onSubmit={change} data-testid="password-form">
        <input type="password" dir="ltr" autoComplete="current-password" placeholder={t('account.currentPassword')} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required data-testid="pw-current" />
        <input type="password" dir="ltr" autoComplete="new-password" placeholder={t('account.newPassword')} minLength={8} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required data-testid="pw-next" />
        <button className="btn btn-ghost" data-testid="pw-save">{t('account.changePassword')}</button>
      </form>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`} data-testid="security-msg">{msg.text}</div>}
      <form className="sub-block danger" onSubmit={remove}>
        <strong>{t('account.deleteAccount')}</strong>
        <p className="muted small">{t('account.deleteHint')}</p>
        <div className="row">
          <input type="password" dir="ltr" autoComplete="current-password" placeholder={t('auth.password')} value={del} onChange={(e) => setDel(e.target.value)} required data-testid="del-password" />
          <button className="btn btn-danger" data-testid="delete-account">{t('account.deleteBtn')}</button>
        </div>
      </form>
    </section>
  );
}

/** Real checks of this computer (database, microphone, English voice, keys). */
function Readiness() {
  const { t, fmt } = useApp();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [keys, setKeys] = useState<SecretsStatus | null>(null);
  const [mic, setMic] = useState<MicState>('unknown');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | null>(null);
  useEffect(() => {
    call(bridge().app.info()).then(setInfo).catch(() => {});
    call(bridge().secrets.status()).then(setKeys).catch(() => {});
    micPermission().then(setMic);
    loadVoices().then(setVoices);
  }, []);
  const size = (b: number) => (b > 1024 * 1024 ? `${fmt(Math.round(b / 104857.6) / 10)} ${t('units.mb')}` : `${fmt(Math.max(1, Math.round(b / 1024)))} ${t('units.kb')}`);
  const v = voices ? pickVoice(voices) : null;
  const rows: { id: string; label: string; tone: 'ok' | 'warn' | 'bad'; text: string }[] = [
    { id: 'db', label: t('home.db'), tone: info ? 'ok' : 'warn', text: info ? t('home.dbOk', { v: info.schemaVersion, s: size(info.dbSizeBytes) }) : '…' },
    { id: 'mic', label: t('home.mic'), tone: mic === 'granted' ? 'ok' : mic === 'denied' ? 'bad' : 'warn', text: mic === 'granted' ? t('home.micGranted') : mic === 'denied' ? t('home.micDenied') : t('home.micPrompt') },
    { id: 'voice', label: t('home.voice'), tone: voices == null ? 'warn' : voices.length ? 'ok' : 'bad', text: voices?.length ? t('home.voiceOk', { n: voices.length, name: v?.name ?? '' }) : t('home.voiceNone') },
    { id: 'claude', label: t('home.claude'), tone: keys?.anthropicApiKey.set ? 'ok' : 'warn', text: keys?.anthropicApiKey.set ? t('home.keySet', { h: keys.anthropicApiKey.hint }) : t('home.keyMissing') },
    { id: 'azure', label: t('home.azure'), tone: keys?.azureSpeechKey.set ? 'ok' : 'warn', text: keys?.azureSpeechKey.set ? t('home.keySet', { h: keys.azureSpeechKey.hint }) : t('home.keyOptional') },
  ];
  return (
    <section className="card" data-testid="readiness">
      <h2 className="card-title">{t('account.readiness')}</h2>
      <ul className="checks">
        {rows.map((r) => (
          <li key={r.id} className={`check ${r.tone}`} data-testid={`check-${r.id}`}>
            <span className="check-icon"><Icon name={r.tone === 'ok' ? 'check' : r.tone === 'bad' ? 'x' : 'alert'} size={16} /></span>
            <div className="check-body"><strong>{r.label}</strong><span className="muted">{r.text}</span></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Which Claude model the tutor uses: quality vs price (saved immediately). */
function ModelRow() {
  const { t, settings, update } = useApp();
  return (
    <div className="form-row">
      <label className="label" htmlFor="model">{t('settings.model')}</label>
      <select id="model" value={settings.tutorModel} onChange={(e) => update({ tutorModel: e.target.value as typeof settings.tutorModel })} dir="ltr" data-testid="tutor-model">
        {TUTOR_MODELS.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <span className="muted small">{t(`settings.modelHint.${settings.tutorModel}`)}</span>
    </div>
  );
}
