import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { Card, NotebookResult, WordDto } from '../../shared/words';
import { bridge, call, type ApiError } from '../lib/api';
import { useApp } from '../lib/settings';
import { say } from '../lib/audio';
import Icon from '../components/Icon';
import { StarButton, WordCard, useDueLabel } from '../words/WordParts';

const TABS = ['all', 'learning', 'due', 'forgotten', 'mastered', 'favorites'] as const;
type Opened = { word: Card | (WordDto & { state: null }); history: { study_date: string; correct: number }[] };

/** Personal word notebook: search (English/Arabic), status tabs, topics, favourites, word details with SRS stats. */
export default function NotebookPage() {
  const { t, fmt, lang, settings } = useApp();
  const dueLabel = useDueLabel();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || 'all';
  const topic = params.get('topic') || '';
  const [query, setQuery] = useState(params.get('q') || '');
  const [debounced, setDebounced] = useState(query);
  const [data, setData] = useState<NotebookResult | null>(null);
  const [open, setOpen] = useState<Opened | null>(null);
  const [error, setError] = useState('');

  useEffect(() => { const id = setTimeout(() => setDebounced(query.trim()), 200); return () => clearTimeout(id); }, [query]);
  const load = () => call(bridge().words.notebook({ q: debounced, topic, status })).then(setData).catch((e: ApiError) => setError(e.code));
  useEffect(() => { load(); }, [debounced, topic, status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const setParam = (k: string, v: string) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  const topicOf = (id: string) => data?.topics.find((x) => x.id === id);
  const toggleFav = async (w: Card) => {
    await call(bridge().words.favorite(w.id, !w.state.favorite));
    setOpen((o) => (o && o.word.id === w.id && o.word.state ? { ...o, word: { ...o.word, state: { ...o.word.state, favorite: !w.state.favorite } } as Card } : o));
    load();
  };
  const openWord = async (id: string) => setOpen(await call(bridge().words.word(id)));
  if (error) return <div className="page"><div className="alert alert-error">{t(`errors.${error}`)}</div></div>;

  return (
    <div className="page">
      <Link to="/words" className="back-link">← {t('words.title')}</Link>
      <h1>{t('words.notebook')}</h1>
      <div className="search-box">
        <Icon name="search" size={18} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('words.nb.search')} autoFocus data-testid="nb-search" />
      </div>
      <div className="chips-row" role="tablist">
        {TABS.map((tb) => (
          <button key={tb} type="button" role="tab" aria-selected={status === tb} className={`tab-chip ${status === tb ? 'active' : ''}`} onClick={() => setParam('status', tb === 'all' ? '' : tb)} data-testid={`nb-tab-${tb}`}>
            {t(`words.nb.tabs.${tb}`)} <span className="count">{fmt(data?.counts[tb] ?? 0)}</span>
          </button>
        ))}
      </div>
      <div className="chips-row">
        <button type="button" className={`tab-chip ${!topic ? 'active' : ''}`} onClick={() => setParam('topic', '')}>{t('words.nb.allTopics')}</button>
        {data?.topics.map((tp) => <button key={tp.id} type="button" className={`tab-chip ${topic === tp.id ? 'active' : ''}`} onClick={() => setParam('topic', tp.id)} data-testid={`topic-chip-${tp.id}`}>{tp.icon} {tp.title[lang]}</button>)}
      </div>
      {!data ? <div className="boot"><div className="spinner" /></div> : (<>
        {data.words.length === 0 && <section className="card center muted" data-testid="nb-empty">{t('words.nb.empty')}</section>}
        <ul className="nb-list" data-testid="nb-list">
          {data.words.map((w) => (
            <li key={w.id} className={`nb-row st-${w.state.status}`} data-testid="nb-row" data-word={w.en}>
              <StarButton small on={w.state.favorite} onClick={() => toggleFav(w)} />
              <button type="button" className="mini-play" onClick={() => say(w.en, settings.speechRate)} aria-label={`play ${w.en}`}><Icon name="speaker" size={14} /></button>
              <button type="button" className="nb-main" onClick={() => openWord(w.id)} data-testid="nb-open">
                <span className="nb-en" dir="ltr">{w.en} <small className="ipa">{w.ipa}</small></span>
                <span className="nb-ar">{w.ar}</span>
              </button>
              <span className="nb-meta">
                <span className={`badge b-${w.state.status}`}>{t(`words.nb.status.${w.state.status}`)}</span>
                <small className="muted">{topicOf(w.topic)?.icon} {dueLabel(w.state.dueDate)}</small>
              </span>
            </li>
          ))}
        </ul>
        {data.upcoming.length > 0 && (
          <section className="card" data-testid="nb-upcoming">
            <h3>{t('words.nb.upcoming')}</h3>
            <ul className="nb-list">
              {data.upcoming.map((w) => (
                <li key={w.id} className="nb-row upcoming">
                  <button type="button" className="mini-play" onClick={() => say(w.en, settings.speechRate)} aria-label={`play ${w.en}`}><Icon name="speaker" size={14} /></button>
                  <button type="button" className="nb-main" onClick={() => openWord(w.id)}><span className="nb-en" dir="ltr">{w.en}</span><span className="nb-ar">{w.ar}</span></button>
                  <Icon name="lock" size={16} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </>)}
      {open && (
        <div className="modal-back" onClick={() => setOpen(null)} role="presentation">
          <div className="modal card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="word-modal">
            <button type="button" className="icon-btn modal-close" onClick={() => setOpen(null)} aria-label={t('words.nb.close')} data-testid="modal-close"><Icon name="x" size={18} /></button>
            <WordCard word={open.word} topic={topicOf(open.word.topic)} favorite={open.word.state?.favorite} onFavorite={open.word.state ? () => toggleFav(open.word as Card) : null} />
            {open.word.state ? (
              <div className="word-stats" data-testid="word-stats">
                <h3>{t('words.nb.stats')}</h3>
                <div className="ws-grid">
                  <div><small>{t('words.nb.correct')}</small><strong className="ok">{fmt(open.word.state.correct)}</strong></div>
                  <div><small>{t('words.nb.wrong')}</small><strong className="bad">{fmt(open.word.state.wrong)}</strong></div>
                  <div><small>{t('words.nb.interval')}</small><strong>{fmt(open.word.state.intervalDays)} {t('words.nb.days')}</strong></div>
                  <div><small>{t('words.nb.nextReview')}</small><strong>{dueLabel(open.word.state.dueDate)}</strong></div>
                </div>
                <div className="history"><small className="muted">{t('words.nb.history')}:</small>
                  {open.history.slice().reverse().map((h, i) => <span key={i} className={`hdot ${h.correct ? 'ok' : 'bad'}`} title={h.study_date}>{h.correct ? '✓' : '✗'}</span>)}
                </div>
              </div>
            ) : <div className="alert alert-warn">{t('words.nb.notLearned')}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
