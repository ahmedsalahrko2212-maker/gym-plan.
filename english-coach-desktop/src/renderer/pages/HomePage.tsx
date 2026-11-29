import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AppInfo, SecretsStatus } from '../../shared/api';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import { bestVoice, loadVoices, micPermission, type MicState } from '../lib/audio';
import Icon from '../components/Icon';
import { BUILT_PHASE } from '../components/Shell';

type Tone = 'ok' | 'warn' | 'bad';

/** Phase 0 home: real readiness checks of this computer + the build roadmap. */
export default function HomePage() {
  const { t, s, fmt } = useApp();
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [keys, setKeys] = useState<SecretsStatus | null>(null);
  const [mic, setMic] = useState<MicState>('unknown');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    call(bridge().app.info()).then(setInfo).catch((e: ApiError) => setError(e.code));
    call(bridge().secrets.status()).then(setKeys).catch((e: ApiError) => setError(e.code));
    micPermission().then(setMic);
    loadVoices().then(setVoices);
  }, []);

  const size = (b: number) => (b > 1024 * 1024 ? `${fmt(Math.round(b / 104857.6) / 10)} ${t('units.mb')}` : `${fmt(Math.max(1, Math.round(b / 1024)))} ${t('units.kb')}`);
  const v = voices ? bestVoice(voices) : null;
  const rows: { id: string; label: string; tone: Tone; text: string; fix?: boolean }[] = [
    { id: 'db', label: t('home.db'), tone: info ? 'ok' : 'bad', text: info ? t('home.dbOk', { v: info.schemaVersion, s: size(info.dbSizeBytes) }) : error },
    { id: 'mic', label: t('home.mic'), tone: mic === 'granted' ? 'ok' : mic === 'denied' ? 'bad' : 'warn', text: mic === 'granted' ? t('home.micGranted') : mic === 'denied' ? t('home.micDenied') : t('home.micPrompt'), fix: mic !== 'granted' },
    { id: 'voice', label: t('home.voice'), tone: voices == null ? 'warn' : voices.length ? 'ok' : 'bad', text: voices?.length ? t('home.voiceOk', { n: voices.length, name: v?.name ?? '' }) : t('home.voiceNone') },
    { id: 'claude', label: t('home.claude'), tone: keys?.anthropicApiKey.set ? 'ok' : 'warn', text: keys?.anthropicApiKey.set ? t('home.keySet', { h: keys.anthropicApiKey.hint }) : t('home.keyMissing'), fix: !keys?.anthropicApiKey.set },
    { id: 'azure', label: t('home.azure'), tone: keys?.azureSpeechKey.set ? 'ok' : 'warn', text: keys?.azureSpeechKey.set ? t('home.keySet', { h: keys.azureSpeechKey.hint }) : t('home.keyOptional') },
  ];

  return (
    <div className="page">
      <header className="page-head">
        <h1>{t('home.title')}</h1>
        <p className="muted">{t('home.subtitle')}</p>
      </header>
      <div className="grid-2">
        <section className="card" data-testid="readiness">
          <h2 className="card-title">{t('home.checks')}</h2>
          <ul className="checks">
            {rows.map((r) => (
              <li key={r.id} className={`check ${r.tone}`} data-testid={`check-${r.id}`}>
                <span className="check-icon"><Icon name={r.tone === 'ok' ? 'check' : r.tone === 'bad' ? 'x' : 'alert'} size={16} /></span>
                <div className="check-body"><strong>{r.label}</strong><span className="muted">{r.text}</span></div>
                {r.fix && <Link to="/settings" className="btn btn-ghost btn-sm">{t('home.fix')}</Link>}
              </li>
            ))}
          </ul>
        </section>
        <section className="card" data-testid="roadmap">
          <h2 className="card-title">{t('home.roadmap')}</h2>
          <ol className="roadmap">
            {s.home.phases.map(([n, title, desc]) => {
              const st = Number(n) <= BUILT_PHASE ? 'done' : Number(n) === BUILT_PHASE + 1 ? 'next' : 'later';
              return (
                <li key={n} className={`road ${st}`}>
                  <span className="road-dot">{st === 'done' ? <Icon name="check" size={14} /> : n}</span>
                  <div><strong>{title}</strong>{st !== 'later' && <span className={`tag tag-${st}`}>{t(`home.${st}`)}</span>}<div className="muted small">{desc}</div></div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </div>
  );
}
