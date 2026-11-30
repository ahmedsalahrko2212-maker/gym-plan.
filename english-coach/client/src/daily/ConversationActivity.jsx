import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext.jsx';
import { useAuth } from '../AuthContext.jsx';
import Icon from '../components/Icon.jsx';
import { speak, canListen, listenOnce, matchesReply } from '../speech.js';
import { useDraft } from './useDraft.js';

export default function ConversationActivity({ content, act, readOnly, enabled, submit, draft }) {
  const { t, pick } = useI18n();
  const { user } = useAuth();
  const C = content.conversation;
  const firstName = (user?.name || 'Sam').split(' ')[0];
  const fill = (s) => s.replaceAll('{name}', firstName);

  const [turn, setTurn] = useDraft(`${draft}:turn`, 0);           // index of the coach line awaiting a reply
  const [log, setLog] = useDraft(`${draft}:log`, []);            // learner replies
  const [spoken, setSpoken] = useDraft(`${draft}:spoken`, 0);    // replies given by voice
  const [repeated, setRepeated] = useDraft(`${draft}:repeated`, []);
  const [heardRepeat, setHeardRepeat] = useState([]);
  const [round, setRound] = useDraft(`${draft}:round`, 1);
  const [input, setInput] = useState('');
  const [fails, setFails] = useState(0);
  const [hint, setHint] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [listening, setListening] = useState(false);
  const [showAr, setShowAr] = useState(false);
  const chatEnd = useRef(null);
  const turnsDone = turn >= C.turns.length;
  const repeatsDone = repeated.length >= C.repeat.length;

  // Coach speaks each new line.
  useEffect(() => {
    if (enabled && !turnsDone) speak(C.turns[turn].coach, 0.9, 1);
    setHint(false); setFails(0); setFeedback(null);
  }, [turn, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { chatEnd.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }, [turn, log.length]);

  useEffect(() => {
    if (turnsDone && repeatsDone && enabled && !act.taskDone && !readOnly) {
      submit({ turns: C.turns.length, repeats: C.repeat.length, spoken });
    }
  }, [turnsDone, repeatsDone, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  const tryReply = (text, byVoice = false) => {
    const cur = C.turns[turn];
    if (matchesReply(text, cur.accept)) {
      setLog((l) => [...l, text]);
      if (byVoice) setSpoken((n) => n + 1);
      setFeedback({ ok: true, text: t('daily.conversation.great') });
      setInput('');
      setTimeout(() => setTurn((n) => n + 1), 600);
    } else {
      setFails((f) => f + 1);
      if (fails + 1 >= 2) setHint(true);
      setFeedback({ ok: false, text: t('daily.conversation.tryAgain') });
    }
  };

  const mic = async () => {
    setListening(true);
    try {
      const heard = await listenOnce();
      setInput(heard.split(' | ')[0]);
      if (heard) {
        const options = heard.split(' | ');
        const ok = options.find((o) => matchesReply(o, C.turns[turn].accept));
        tryReply(ok || options[0], true);
      }
    } catch { setFeedback({ ok: false, text: t('daily.conversation.noMic') }); } finally { setListening(false); }
  };

  const restart = () => { setTurn(0); setLog([]); setRound((r) => r + 1); };

  return (
    <div className="activity">
      <p className="instructions">{t('daily.conversation.instructions')}</p>
      <div className="context-note">{pick(C.scenario)}</div>

      <h3 className="section-title">{t('daily.conversation.part1')} {round > 1 && <span className="chip chip-soft">#{round}</span>}</h3>
      <label className="toggle mb"><input type="checkbox" checked={showAr} onChange={(e) => setShowAr(e.target.checked)} /> {t('daily.conversation.translation')}</label>
      <div className="chat" data-testid="chat">
        {C.turns.slice(0, Math.min(turn + 1, C.turns.length)).map((tn, i) => (
          <div key={i}>
            <div className="msg coach">
              <span className="msg-avatar">🤖</span>
              <div className="msg-bubble">
                <button type="button" className="mini-play" onClick={() => speak(tn.coach, 0.85, 1)} aria-label="play"><Icon name="speaker" size={15} /></button>
                <span dir="ltr">{tn.coach}</span>
                {showAr && <div className="ar">{tn.coachAr}</div>}
              </div>
            </div>
            {log[i] !== undefined && i < turn && (
              <div className="msg me"><div className="msg-bubble" dir="ltr">{log[i]}</div></div>
            )}
          </div>
        ))}
        <div ref={chatEnd} />
      </div>

      {!turnsDone ? (
        <div className="reply-box">
          <div className="reply-label">{t('daily.conversation.yourTurn')}</div>
          <form className="reply-row" onSubmit={(e) => { e.preventDefault(); if (input.trim()) tryReply(input); }}>
            <input dir="ltr" value={input} onChange={(e) => setInput(e.target.value)} placeholder={t('daily.conversation.placeholder')} data-testid="reply-input" disabled={!enabled} />
            {canListen() && (
              <button type="button" className={`btn btn-ghost icon-only ${listening ? 'rec' : ''}`} onClick={mic} disabled={!enabled || listening} aria-label={t('daily.conversation.mic')}>
                <Icon name="mic" />
              </button>
            )}
            <button className="btn btn-primary" disabled={!enabled || !input.trim()} data-testid="reply-send">{t('daily.conversation.send')}</button>
          </form>
          {listening && <div className="hint">{t('daily.conversation.listening')}</div>}
          {feedback && <div className={`alert ${feedback.ok ? 'alert-success' : 'alert-warn'}`} data-testid="reply-feedback">{feedback.text}</div>}
          <div className="reply-tools">
            <button type="button" className="link" onClick={() => setHint((h) => !h)} data-testid="reply-hint">💡 {t('daily.conversation.hint')}</button>
            {hint && (
              <span className="hint-box" data-testid="hint-text">
                <span dir="ltr">{fill(C.turns[turn].reply)}</span> — {fill(C.turns[turn].replyAr)}
                <button type="button" className="mini-play" onClick={() => speak(fill(C.turns[turn].reply).split(' / ')[0], 0.8)} aria-label="play"><Icon name="speaker" size={14} /></button>
              </span>
            )}
          </div>
        </div>
      ) : (
        act.taskDone && <button type="button" className="btn btn-ghost btn-block" onClick={restart} data-testid="conv-again">↻ {t('daily.conversation.again')}</button>
      )}

      <h3 className="section-title">{t('daily.conversation.part2')}</h3>
      <p className="hint">{t('daily.conversation.repeatInstr')}</p>
      <ul className="repeat-list">
        {C.repeat.map((s, i) => {
          const done = repeated.includes(i);
          return (
            <li key={i} className={done ? 'done' : ''} data-testid="repeat-item">
              <button type="button" className="btn btn-sm btn-ghost" disabled={!enabled}
                onClick={() => { speak(s, 0.8); setHeardRepeat((h) => [...new Set([...h, i])]); }} data-testid="repeat-listen">
                <Icon name="speaker" size={15} /> {t('daily.conversation.listen')}
              </button>
              <span dir="ltr" className="flex1">{s}</span>
              <button type="button" className={`btn btn-sm ${done ? 'btn-success' : 'btn-outline'}`}
                disabled={!enabled || done || !(heardRepeat.includes(i))}
                onClick={() => setRepeated((r) => [...new Set([...r, i])])} data-testid="repeat-done">
                {t('daily.conversation.iRepeated')}
              </button>
            </li>
          );
        })}
      </ul>
      {act.taskDone && <div className="alert alert-success" data-testid="task-result">{t('daily.conversation.done')}</div>}
    </div>
  );
}
