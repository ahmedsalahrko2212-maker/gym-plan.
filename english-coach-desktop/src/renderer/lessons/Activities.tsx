import { useEffect, useRef, useState } from 'react';
import type { ActivityState, PublicDay } from '../../shared/course';
import { useApp } from '../lib/settings';
import { matchesReply, Recorder, say, saySequence, stopSpeaking } from '../lib/audio';
import Icon from '../components/Icon';
import { useField } from './draft';
import { ChoiceList, Dialogue } from './parts';

export interface ActivityProps {
  content: PublicDay; act: ActivityState; enabled: boolean; readOnly: boolean; userName: string;
  submit(result: unknown): Promise<Record<string, unknown> | null>;
}
type Answers = Record<number, number>;
const R = (act: ActivityState) => act.result as { score?: number; total?: number; correct?: number[]; answers?: number[] } | null;

// ---------------------------------------------------------------- listening
export function ListeningActivity({ content, act, readOnly, submit }: ActivityProps) {
  const { t, lang, settings } = useApp();
  const L = content.listening;
  const [answers, setAnswers] = useField<Answers>('answers', {});
  const [plays, setPlays] = useField('plays', 0);
  const [showText, setShowText] = useState(false);
  const [showAr, setShowAr] = useState(false);
  const [slow, setSlow] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const cancel = useRef<() => void>();
  const result = R(act);
  const rate = slow ? 0.65 : settings.speechRate;
  useEffect(() => () => cancel.current?.(), []);

  const playAll = () => {
    if (playing) { cancel.current?.(); setPlaying(false); setCurrent(-1); return; }
    setPlaying(true);
    cancel.current = saySequence(L.lines, { rate, onLine: setCurrent, onEnd: () => { setPlaying(false); setCurrent(-1); setPlays((n) => n + 1); } });
  };
  const playLine = (i: number) => { cancel.current?.(); setPlaying(false); setCurrent(i); say(L.lines[i].en, rate, L.lines[i].who === 'B' ? 1 : 0).then(() => setCurrent(-1)); };
  const check = async () => {
    if (L.questions.some((_, i) => answers[i] === undefined)) { setError(t('daily.listening.answerAll')); return; }
    setError(''); stopSpeaking();
    await submit({ answers: L.questions.map((_, i) => answers[i]) });
  };

  return (
    <div className="activity">
      <p className="instructions">{t('daily.listening.instructions')}</p>
      <div className="context-note">{L.context[lang]}</div>
      <div className="player-bar">
        <button type="button" className="btn btn-primary" onClick={playAll} data-testid="play-dialogue"><Icon name={playing ? 'pause' : 'play'} size={18} /> {playing ? t('daily.listening.stop') : t('daily.listening.playAll')}</button>
        <label className="check-line"><input type="checkbox" checked={slow} onChange={(e) => setSlow(e.target.checked)} /> 🐢 {t('daily.listening.slow')}</label>
        <label className="check-line"><input type="checkbox" checked={showText} onChange={(e) => setShowText(e.target.checked)} data-testid="show-text" /> {t('daily.listening.showText')}</label>
        <label className="check-line"><input type="checkbox" checked={showAr} onChange={(e) => setShowAr(e.target.checked)} /> {t('daily.listening.showAr')}</label>
        {plays > 0 && <span className="tag">×{plays}</span>}
      </div>
      <Dialogue cast={L.cast} lines={L.lines} showText={showText || Boolean(result)} showAr={showAr} current={current} onPlayLine={playLine} />
      <h3>{t('daily.listening.questions')}</h3>
      {L.questions.map((q, i) => (
        <div key={i} className="q-block" data-testid="listening-question">
          <p className="q-prompt-sm">{i + 1}. {q.prompt[lang]}</p>
          <ChoiceList options={q.options} value={result ? undefined : answers[i]} correct={result ? q.answer : undefined}
            onChange={(v) => setAnswers((a) => ({ ...a, [i]: v }))} disabled={readOnly} />
        </div>
      ))}
      {error && <div className="alert alert-error">{error}</div>}
      {result ? <div className="alert alert-ok" data-testid="task-result">{t('daily.listening.score', { s: result.score!, t: result.total! })}</div>
        : !readOnly && <button type="button" className="btn btn-primary btn-block" onClick={check} data-testid="task-submit">{t('daily.listening.check')}</button>}
    </div>
  );
}

// ---------------------------------------------------------------- vocabulary
export function VocabularyActivity({ content, act, readOnly, enabled, submit }: ActivityProps) {
  const { t, fmt, settings } = useApp();
  const words = content.vocabulary;
  const [seen, setSeen] = useField<string[]>('seen', []);
  const [flipped, setFlipped] = useField<string[]>('flipped', []);
  const allSeen = words.every((w) => seen.includes(w.en));
  useEffect(() => { if (allSeen && enabled && !act.taskDone && !readOnly) submit({ seen }); }, [allSeen, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const flip = (en: string) => {
    setFlipped((f) => (f.includes(en) ? f.filter((x) => x !== en) : [...f, en]));
    if (!seen.includes(en)) { setSeen((s) => [...s, en]); say(en, settings.speechRate * 0.9); }
  };
  return (
    <div className="activity">
      <p className="instructions">{t('daily.vocabulary.instructions')}</p>
      <div className="row">
        <span className="tag tag-next" data-testid="vocab-progress">{t('daily.vocabulary.seen', { s: seen.length, t: words.length })}</span>
        <div className="bar flex1"><span style={{ inlineSize: `${(seen.length / words.length) * 100}%` }} /></div>
      </div>
      <div className="flash-grid">
        {words.map((w) => {
          const open = flipped.includes(w.en) || act.taskDone;
          return (
            <div key={w.en} className={`flash ${open ? 'open' : ''} ${seen.includes(w.en) ? 'seen' : ''}`} data-testid="flashcard">
              <button type="button" className="mini-play word-play" onClick={() => say(w.en, settings.speechRate * 0.9)} aria-label={`play ${w.en}`}><Icon name="speaker" size={16} /></button>
              <button type="button" className="flash-face" onClick={() => flip(w.en)} disabled={readOnly && !act.taskDone} data-testid="flip">
                <div className="word-en" dir="ltr">{w.en}</div>
                <div className="say"><small>{t('daily.vocabulary.say')}</small> {w.say}</div>
                {open ? (
                  <div className="flash-back">
                    <div className="word-ar">{w.ar}</div>
                    <div className="example" dir="ltr">{w.example}</div>
                    <div className="example-ar" dir="rtl">{w.exampleAr}</div>
                  </div>
                ) : <span className="flip-hint">{t('daily.vocabulary.flip')} ↻</span>}
              </button>
              {open && <button type="button" className="btn btn-ghost btn-sm" onClick={() => say(w.example, settings.speechRate)}><Icon name="speaker" size={14} /> {t('daily.vocabulary.example')}</button>}
            </div>
          );
        })}
      </div>
      {act.taskDone && <div className="alert alert-ok" data-testid="task-result">{t('daily.vocabulary.done')} ({fmt(words.length)})</div>}
    </div>
  );
}

// ---------------------------------------------------------------- video (animated scene)
export function VideoActivity({ content, act, readOnly, submit }: ActivityProps) {
  const { t, lang, settings } = useApp();
  const V = content.video;
  const [idx, setIdx] = useField('idx', 0);
  const [watched, setWatched] = useField('watched', false);
  const [answers, setAnswers] = useField<Answers>('answers', {});
  const [subsAr, setSubsAr] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const cancel = useRef<() => void>();
  const line = V.scenes[idx];
  const last = V.scenes.length - 1;
  const result = R(act);
  useEffect(() => () => cancel.current?.(), []);
  useEffect(() => { if (idx === last && !watched) setWatched(true); }, [idx, last]); // eslint-disable-line react-hooks/exhaustive-deps

  const play = () => {
    if (playing) { cancel.current?.(); setPlaying(false); return; }
    setPlaying(true);
    cancel.current = saySequence(V.scenes, { rate: settings.speechRate, startAt: idx === last ? 0 : idx, onLine: setIdx, onEnd: () => { setPlaying(false); setWatched(true); } });
  };
  const go = (n: number) => { cancel.current?.(); setPlaying(false); setIdx(n); say(V.scenes[n].en, settings.speechRate, V.scenes[n].who === 'B' ? 1 : 0); };
  const check = async () => {
    if (!watched) { setError(t('daily.video.watchFirst')); return; }
    if (V.translate.some((_, i) => answers[i] === undefined)) { setError(t('daily.listening.answerAll')); return; }
    setError('');
    await submit({ watched: true, answers: V.translate.map((_, i) => answers[i]) });
  };

  return (
    <div className="activity">
      <p className="instructions">{t('daily.video.instructions')}</p>
      <div className="scene" data-testid="scene">
        <div className="scene-title">🎬 {V.title[lang]}</div>
        <div className="stage">
          {Object.entries(V.cast).map(([k, c]) => (
            <div key={k} className={`actor ${line.who === k ? 'speaking' : ''}`}><span className="actor-emoji">{c.emoji}</span><span className="actor-name">{c.name}</span></div>
          ))}
        </div>
        <div className="subtitles">
          <div className="sub-en" dir="ltr">{line.en}</div>
          {subsAr && <div className="sub-ar" dir="rtl">{line.ar}</div>}
        </div>
        <div className="bar"><span style={{ inlineSize: `${((idx + 1) / V.scenes.length) * 100}%` }} /></div>
        <div className="scene-controls">
          <button type="button" className="btn btn-ghost" onClick={() => go(Math.max(0, idx - 1))} disabled={idx === 0}>{t('daily.video.prev')}</button>
          <button type="button" className="btn btn-primary" onClick={play} data-testid="scene-play"><Icon name={playing ? 'pause' : 'play'} size={18} /> {playing ? t('daily.video.pause') : t('daily.video.play')}</button>
          <button type="button" className="btn btn-ghost" onClick={() => go(Math.min(last, idx + 1))} disabled={idx === last} data-testid="scene-next">{t('daily.video.next')}</button>
        </div>
        <div className="row-between">
          <small className="muted">{t('daily.video.line', { n: idx + 1, t: V.scenes.length })}</small>
          <label className="check-line"><input type="checkbox" checked={subsAr} onChange={(e) => setSubsAr(e.target.checked)} /> {t('daily.video.subtitlesAr')}</label>
          {watched && <span className="tag tag-done" data-testid="watched">{t('daily.video.watched')}</span>}
        </div>
      </div>
      <h3>{t('daily.video.translate')}</h3>
      {V.translate.map((q, i) => (
        <div key={i} className="q-block" data-testid="translate-question">
          <p className="q-text-sm" dir="ltr">{q.en}</p>
          <ChoiceList options={q.options} value={result ? undefined : answers[i]} correct={result ? q.answer : undefined} onChange={(v) => setAnswers((a) => ({ ...a, [i]: v }))} disabled={readOnly} />
        </div>
      ))}
      {error && <div className="alert alert-error">{error}</div>}
      {result ? <div className="alert alert-ok" data-testid="task-result">{t('daily.listening.score', { s: result.score!, t: result.total! })}</div>
        : !readOnly && <button type="button" className="btn btn-primary btn-block" onClick={check} data-testid="task-submit">{t('daily.video.check')}</button>}
    </div>
  );
}

// ---------------------------------------------------------------- conversation
/** Record button with level meter and playback of the take. Reports a valid recording (sound heard). */
function RecordButton({ label, onRecorded, testid, disabled }: { label: string; onRecorded(ok: boolean): void; testid: string; disabled?: boolean }) {
  const { t, settings } = useApp();
  const rec = useRef<Recorder | null>(null);
  const [state, setState] = useState<'idle' | 'rec' | 'done'>('idle');
  const [level, setLevel] = useState(0);
  const [take, setTake] = useState<{ url: string; peak: number } | null>(null);
  const [err, setErr] = useState('');
  const audio = useRef<HTMLAudioElement>(null);
  useEffect(() => () => { if (take) URL.revokeObjectURL(take.url); }, [take]);

  const toggle = async () => {
    setErr('');
    if (state !== 'rec') {
      try { stopSpeaking(); rec.current = new Recorder(); await rec.current.start(settings.microphoneId, setLevel); setState('rec'); } catch { setErr(t('daily.conversation.noMicFallback')); onRecorded(false); }
      return;
    }
    const r = await rec.current!.stop();
    setLevel(0); setTake(r); setState('done');
    const ok = r.peak >= 3;
    if (!ok) setErr(t('daily.conversation.tooQuiet'));
    onRecorded(ok);
  };
  return (
    <span className="rec-wrap">
      <button type="button" className={`btn btn-sm ${state === 'rec' ? 'btn-danger' : 'btn-ghost'}`} onClick={toggle} disabled={disabled} data-testid={testid}>
        <Icon name="mic" size={15} /> {state === 'rec' ? t('daily.conversation.stopRec') : label}
      </button>
      {state === 'rec' && <span className="meter small-meter"><span style={{ inlineSize: `${level}%` }} /></span>}
      {take && state === 'done' && <button type="button" className="btn btn-sm btn-ghost" onClick={() => audio.current?.play()} data-testid={`${testid}-play`}><Icon name="play" size={14} /> {t('daily.conversation.myVoice')}</button>}
      {take && <audio ref={audio} src={take.url} />}
      {err && <span className="small warn-text" data-testid={`${testid}-err`}>{err}</span>}
    </span>
  );
}

export function ConversationActivity({ content, act, readOnly, enabled, submit, userName }: ActivityProps) {
  const { t, lang, settings } = useApp();
  const C = content.conversation;
  const first = (userName || 'Sam').split(' ')[0];
  const fill = (s: string) => s.replaceAll('{name}', first);
  const [turn, setTurn] = useField('turn', 0);
  const [log, setLog] = useField<string[]>('log', []);
  const [repeated, setRepeated] = useField<number[]>('repeated', []);
  const [recorded, setRecorded] = useField('recorded', 0);
  const [round, setRound] = useField('round', 1);
  const [heard, setHeard] = useState<number[]>([]);
  const [noMic, setNoMic] = useState(false);
  const [input, setInput] = useState('');
  const [fails, setFails] = useState(0);
  const [hint, setHint] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [showAr, setShowAr] = useState(false);
  const chatEnd = useRef<HTMLDivElement>(null);
  const turnsDone = turn >= C.turns.length;
  const repeatsDone = repeated.length >= C.repeat.length;

  useEffect(() => {
    if (enabled && !turnsDone) say(C.turns[turn].coach, settings.speechRate, 1);
    setHint(false); setFails(0); setFeedback(null);
  }, [turn, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { chatEnd.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, [turn, log.length]);
  useEffect(() => {
    if (turnsDone && repeatsDone && enabled && !act.taskDone && !readOnly) submit({ turns: C.turns.length, repeats: C.repeat.length, recorded });
  }, [turnsDone, repeatsDone, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const tryReply = (text: string) => {
    if (matchesReply(text, C.turns[turn].accept)) {
      setLog((l) => [...l, text]);
      setFeedback({ ok: true, text: t('daily.conversation.great') });
      setInput('');
      setTimeout(() => setTurn((n) => n + 1), 500);
    } else {
      setFails((f) => f + 1);
      if (fails + 1 >= 2) setHint(true);
      setFeedback({ ok: false, text: t('daily.conversation.tryAgain') });
    }
  };
  const restart = () => { setTurn(0); setLog([]); setRound((r) => r + 1); };
  const markRepeated = (i: number) => setRepeated((r) => [...new Set([...r, i])]);

  return (
    <div className="activity">
      <p className="instructions">{t('daily.conversation.instructions')}</p>
      <div className="context-note">{C.scenario[lang]}</div>
      <div className="row-between">
        <h3>{t('daily.conversation.part1')} {round > 1 && <span className="tag">#{round}</span>}</h3>
        <label className="check-line"><input type="checkbox" checked={showAr} onChange={(e) => setShowAr(e.target.checked)} /> {t('daily.conversation.translation')}</label>
      </div>
      <div className="chat" data-testid="chat">
        {C.turns.slice(0, Math.min(turn + 1, C.turns.length)).map((tn, i) => (
          <div key={i}>
            <div className="msg coach">
              <span className="msg-avatar">🤖</span>
              <div className="msg-bubble">
                <button type="button" className="mini-play" onClick={() => say(tn.coach, settings.speechRate, 1)} aria-label="play"><Icon name="speaker" size={14} /></button>
                <span dir="ltr">{tn.coach}</span>
                {showAr && <div className="ar">{tn.coachAr}</div>}
              </div>
            </div>
            {log[i] !== undefined && i < turn && <div className="msg me"><div className="msg-bubble" dir="ltr">{log[i]}</div></div>}
          </div>
        ))}
        <div ref={chatEnd} />
      </div>
      {!turnsDone ? (
        <div className="reply-box">
          <div className="row-between">
            <strong>{t('daily.conversation.yourTurn')}</strong>
            <RecordButton label={t('daily.conversation.recordReply')} onRecorded={(ok) => ok && setRecorded((n) => n + 1)} testid="reply-record" disabled={!enabled} />
          </div>
          <form className="reply-row" onSubmit={(e) => { e.preventDefault(); if (input.trim()) tryReply(input); }}>
            <input dir="ltr" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('daily.conversation.placeholder')} data-testid="reply-input" disabled={!enabled} />
            <button className="btn btn-primary" disabled={!enabled || !input.trim()} data-testid="reply-send">{t('daily.conversation.send')}</button>
          </form>
          {feedback && <div className={`alert ${feedback.ok ? 'alert-ok' : 'alert-warn'}`} data-testid="reply-feedback">{feedback.text}</div>}
          <div className="row">
            <button type="button" className="link" onClick={() => setHint((h) => !h)} data-testid="reply-hint">💡 {t('daily.conversation.hint')}</button>
            {hint && (
              <span className="hint-box" data-testid="hint-text">
                <span dir="ltr">{fill(C.turns[turn].reply)}</span> — {fill(C.turns[turn].replyAr)}
                <button type="button" className="mini-play" onClick={() => say(fill(C.turns[turn].reply), settings.speechRate * 0.9)} aria-label="play"><Icon name="speaker" size={13} /></button>
              </span>
            )}
          </div>
        </div>
      ) : act.taskDone && <button type="button" className="btn btn-ghost btn-block" onClick={restart} data-testid="conv-again">↻ {t('daily.conversation.again')}</button>}

      <h3>{t('daily.conversation.part2')}</h3>
      <p className="hint">{t('daily.conversation.repeatInstr')}</p>
      <ul className="repeat-list">
        {C.repeat.map((s, i) => {
          const done = repeated.includes(i);
          const listened = heard.includes(i);
          return (
            <li key={i} className={done ? 'done' : ''} data-testid="repeat-item">
              <button type="button" className="btn btn-sm btn-ghost" disabled={!enabled} onClick={() => { say(s, settings.speechRate * 0.9); setHeard((h) => [...new Set([...h, i])]); }} data-testid="repeat-listen">
                <Icon name="speaker" size={14} /> {t('daily.conversation.listen')}
              </button>
              <span dir="ltr" className="flex1">{s}</span>
              {done ? <span className="tag tag-done">{t('daily.conversation.recorded')}</span> : noMic
                ? <button type="button" className="btn btn-sm btn-ghost" disabled={!enabled || !listened} onClick={() => markRepeated(i)} data-testid="repeat-done">{t('daily.conversation.iRepeated')}</button>
                : <RecordButton label={t('daily.conversation.record')} disabled={!enabled || !listened} testid="repeat-record"
                    onRecorded={(ok) => { if (ok) { markRepeated(i); setRecorded((n) => n + 1); } }} />}
            </li>
          );
        })}
      </ul>
      {!noMic && !repeatsDone && <button type="button" className="link small" onClick={() => setNoMic(true)} data-testid="no-mic">{t('daily.conversation.noMic')}</button>}
      {act.taskDone && <div className="alert alert-ok" data-testid="task-result">{t('daily.conversation.done')}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- review
export function ReviewActivity({ content, act, readOnly, submit }: ActivityProps) {
  const { t, settings } = useApp();
  const items = content.review.items;
  const [answers, setAnswers] = useField<number[]>('answers', []);
  const [pos, setPos] = useField('pos', 0);
  const [busy, setBusy] = useState(false);
  const result = R(act);
  if (result || readOnly) {
    return (
      <div className="activity">
        {result && <div className="alert alert-ok" data-testid="task-result">{t('daily.review.score', { s: result.score!, t: result.total! })}</div>}
        <div className="review-summary">{items.map((it) => <span key={it.en} className="tag" dir="ltr">{it.en} — {it.options[it.answer]}</span>)}</div>
      </div>
    );
  }
  const i = Math.min(pos, items.length - 1);
  const it = items[i];
  const chosen = answers[i];
  const answered = chosen !== undefined && chosen !== null;
  const finish = async () => { setBusy(true); try { await submit({ answers }); } finally { setBusy(false); } };
  return (
    <div className="activity">
      <p className="instructions">{t('daily.review.instructions')}</p>
      <div className="row"><span className="tag tag-next">{t('daily.review.itemOf', { n: i + 1, t: items.length })}</span><div className="bar flex1"><span style={{ inlineSize: `${((i + (answered ? 1 : 0)) / items.length) * 100}%` }} /></div></div>
      <div className="review-card" data-testid="review-card">
        {it.fromEarlierDay && <span className="tag">{t('daily.review.earlier')}</span>}
        <div className="word-en big" dir="ltr">{it.en}</div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => say(it.en, settings.speechRate * 0.9)}><Icon name="speaker" size={14} /> {it.say}</button>
      </div>
      <ChoiceList options={it.options} value={chosen} correct={answered ? it.answer : undefined} onChange={(v) => setAnswers((a) => { const n = [...a]; n[i] = v; return n; })} testid="review-option" />
      <div className="row-between mt">
        <span />
        {i === items.length - 1
          ? <button type="button" className="btn btn-primary" disabled={!answered || busy} onClick={finish} data-testid="task-submit">{t('daily.review.finish')}</button>
          : <button type="button" className="btn btn-primary" disabled={!answered} onClick={() => setPos(i + 1)} data-testid="review-next">{t('daily.review.next')}</button>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- quiz
export function QuizActivity({ content, act, readOnly, submit }: ActivityProps) {
  const { t, lang, settings } = useApp();
  const qs = content.quiz;
  const [answers, setAnswers] = useField<Answers>('answers', {});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const result = R(act);
  const send = async () => {
    if (qs.some((_, i) => answers[i] === undefined)) { setError(t('daily.quiz.answerAll')); return; }
    setError(''); setBusy(true);
    try { await submit({ answers: qs.map((_, i) => answers[i]) }); } finally { setBusy(false); }
  };
  return (
    <div className="activity">
      <p className="instructions">{t('daily.quiz.instructions')}</p>
      {result && <div className="alert alert-ok" data-testid="task-result">{t('daily.quiz.score', { s: result.score!, t: result.total! })}</div>}
      {qs.map((q, i) => (
        <div key={i} className="q-block" data-testid="quiz-question">
          <p className="q-prompt-sm">{i + 1}. {q.prompt[lang]}</p>
          {q.type === 'listen' && <button type="button" className="btn btn-primary btn-sm" onClick={() => say(q.audio!, settings.speechRate)}><Icon name="speaker" size={15} /> {t('placement.play')}</button>}
          {q.text && <div className="q-text-sm" dir="ltr">{q.text}</div>}
          <ChoiceList options={q.options} value={result ? result.answers?.[i] : answers[i]} correct={result?.correct ? result.correct[i] : undefined}
            onChange={(v) => setAnswers((a) => ({ ...a, [i]: v }))} disabled={readOnly} testid="quiz-option" />
        </div>
      ))}
      {error && <div className="alert alert-error">{error}</div>}
      {!result && !readOnly && <button type="button" className="btn btn-primary btn-block btn-lg" onClick={send} disabled={busy} data-testid="task-submit">{t('daily.quiz.submit')}</button>}
    </div>
  );
}
