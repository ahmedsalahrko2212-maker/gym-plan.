import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, today } from '../api.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import WordCard, { StarButton } from '../words/WordCard.jsx';
import { speak } from '../speech.js';
import { useDueLabel } from './ReviewPage.jsx';

const TABS = ['all', 'learning', 'due', 'forgotten', 'mastered', 'favorites'];

export default function NotebookPage() {
  const { t, pick, fmt } = useI18n();
  const dueLabel = useDueLabel();
  const [params, setParams] = useSearchParams();
  const status = params.get('status') || 'all';
  const topic = params.get('topic') || '';
  const [query, setQuery] = useState(params.get('q') || '');
  const [debounced, setDebounced] = useState(query);
  const [data, setData] = useState(null);
  const [topics, setTopics] = useState([]);
  const [open, setOpen] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { api('GET', '/api/words/topics').then((r) => setTopics(r.topics)).catch(() => {}); }, []);
  useEffect(() => { const id = setTimeout(() => setDebounced(query.trim()), 250); return () => clearTimeout(id); }, [query]);

  const url = useMemo(() => {
    const p = new URLSearchParams({ today: today(), status });
    if (topic) p.set('topic', topic);
    if (debounced) p.set('q', debounced);
    return `/api/words/notebook?${p}`;
  }, [status, topic, debounced]);

  const load = () => api('GET', url).then(setData).catch((e) => setError(e.code));
  useEffect(() => { load(); }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const setParam = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  const topicOf = (id) => topics.find((x) => x.id === id);

  const toggleFav = async (w) => {
    await api('POST', `/api/words/word/${w.id}/favorite`, { favorite: !w.state.favorite });
    setOpen((o) => (o && o.word.id === w.id ? { ...o, word: { ...o.word, state: { ...o.word.state, favorite: !w.state.favorite } } } : o));
    load();
  };
  const openWord = async (id) => setOpen(await api('GET', `/api/words/word/${id}?today=${today()}`));

  if (error) return <div className="alert alert-error">{t(`errors.${error}`)}</div>;

  return (
    <div className="page">
      <Link to="/words" className="back-link">← {t('words.title')}</Link>
      <h1 className="page-title">{t('words.notebook')}</h1>

      <div className="search-box">
        <Icon name="search" size={18} />
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setParam('q', e.target.value); }} placeholder={t('words.nb.search')} data-testid="nb-search" />
      </div>

      <div className="chips-row" role="tablist">
        {TABS.map((tb) => (
          <button key={tb} type="button" className={`tab-chip ${status === tb ? 'active' : ''}`} onClick={() => setParam('status', tb === 'all' ? '' : tb)} data-testid={`tab-${tb}`}>
            {t(`words.nb.tabs.${tb}`)} <span className="count">{fmt(data?.counts[tb] ?? 0)}</span>
          </button>
        ))}
      </div>
      <div className="chips-row">
        <button type="button" className={`topic-chip ${!topic ? 'active' : ''}`} onClick={() => setParam('topic', '')}>{t('words.nb.allTopics')}</button>
        {topics.map((tp) => (
          <button key={tp.id} type="button" className={`topic-chip ${topic === tp.id ? 'active' : ''}`} onClick={() => setParam('topic', tp.id)} data-testid={`topic-chip-${tp.id}`}>
            {tp.icon} {pick(tp.title)}
          </button>
        ))}
      </div>

      {!data ? <div className="center-block"><div className="spinner" /></div> : (
        <>
          {data.words.length === 0 && <div className="card center muted" data-testid="nb-empty">{t('words.nb.empty')}</div>}
          <ul className="nb-list" data-testid="nb-list">
            {data.words.map((w) => (
              <li key={w.id} className={`nb-row st-${w.state.status}`} data-testid="nb-row" data-word={w.en}>
                <StarButton small on={w.state.favorite} onClick={() => toggleFav(w)} />
                <button type="button" className="mini-play" onClick={() => speak(w.en, 0.85)} aria-label={`play ${w.en}`}><Icon name="speaker" size={15} /></button>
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
            <div className="card" data-testid="nb-upcoming">
              <h3 className="section-title">{t('words.nb.upcoming')}</h3>
              <ul className="nb-list">
                {data.upcoming.map((w) => (
                  <li key={w.id} className="nb-row upcoming">
                    <button type="button" className="mini-play" onClick={() => speak(w.en, 0.85)} aria-label={`play ${w.en}`}><Icon name="speaker" size={15} /></button>
                    <button type="button" className="nb-main" onClick={() => openWord(w.id)}>
                      <span className="nb-en" dir="ltr">{w.en}</span><span className="nb-ar">{w.ar}</span>
                    </button>
                    <Icon name="lock" size={16} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {open && (
        <div className="modal-back" onClick={() => setOpen(null)} role="presentation">
          <div className="modal card" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} data-testid="word-modal">
            <button type="button" className="modal-close btn btn-ghost icon-only" onClick={() => setOpen(null)} aria-label={t('words.nb.close')} data-testid="modal-close">✕</button>
            <WordCard word={open.word} topic={topicOf(open.word.topic)} favorite={open.word.state?.favorite}
              onFavorite={open.word.state ? () => toggleFav(open.word) : null} />
            {open.word.state ? (
              <div className="word-stats" data-testid="word-stats">
                <h3 className="section-title">{t('words.nb.stats')}</h3>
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
