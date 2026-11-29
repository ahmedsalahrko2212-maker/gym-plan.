import { Link } from 'react-router-dom';
import { useI18n } from '../i18n/I18nContext.jsx';
import Icon from '../components/Icon.jsx';
import { SkillBars, CompareBars } from '../charts/Charts.jsx';
import ExamItem from './ExamItem.jsx';

export default function ExamReport({ exam }) {
  const { t, pick, fmt } = useI18n();
  const r = exam.report;
  const sk = (s) => t(`exams.skills.${s}`);
  const list = (xs) => (xs.length ? xs.map(sk).join('، ') : t('exams.report.none'));

  return (
    <div className="exam-report viz-root" data-testid="exam-report">
      <section className={`card report-hero ${r.passed ? 'pass' : 'fail'}`}>
        <div className="hero-score" dir="ltr" data-testid="report-overall">{fmt(r.overall)}%</div>
        <div>
          <div className={`res big ${r.passed ? 'ok' : 'bad'}`} data-testid="report-result">{r.passed ? t('exams.report.passed') : `✗ ${t('exams.report.failed')}`}</div>
          <p className="muted small">{t('exams.report.rules', { o: r.rules.overall, s: r.rules.skill })}</p>
        </div>
      </section>

      {r.type === 'monthly' && (r.promotion
        ? <div className="alert alert-success big-alert" data-testid="promotion">{t('exams.report.promoted', { from: pick(r.promotion.from.title), to: pick(r.promotion.to.title) })}</div>
        : r.notReadyBecause?.length > 0 && <div className="alert alert-warn" data-testid="not-ready">{t('exams.report.notReady', { list: r.notReadyBecause.map((x) => (x === 'overall' ? t('exams.report.overallReason') : sk(x))).join('، ') })}</div>)}

      <section className="card">
        <h3 className="section-title"><Icon name="chart" /> {t('exams.report.skills')}</h3>
        <SkillBars passValue={r.rules.skill} passLabel={t('exams.passLine', { n: r.rules.skill })} ariaLabel={t('exams.report.skills')}
          rows={r.sections.map((s) => ({ key: s.skill, label: sk(s.skill), value: s.assessed ? s.score : null, status: s.status, statusLabel: t(`exams.report.${s.status}`) }))} />
      </section>

      {r.comparison && (
        <section className="card" data-testid="comparison">
          <h3 className="section-title">📈 {t('exams.report.comparison')}</h3>
          {r.comparison.previous ? (
            <CompareBars legend={[t('exams.report.previousMonth'), t('exams.report.thisMonth')]}
              rows={r.comparison.skills.map((s) => ({ key: s.skill, label: sk(s.skill), before: s.before, now: s.now, delta: s.delta }))} />
          ) : <p className="muted">{t('exams.report.firstMonthly')}</p>}
        </section>
      )}

      {r.development && (
        <section className="card" data-testid="development">
          <h3 className="section-title">🌱 {t('exams.report.development')}</h3>
          <div className="dev-grid">
            <DevCard title={sk('listening')} rows={[
              [t('exams.report.examNow'), pctv(r.development.listening.examNow)], [t('exams.report.weeklyAvg'), pctv(r.development.listening.weeklyAvg)],
              [t('exams.report.examBefore'), pctv(r.development.listening.examBefore)], [t('exams.report.videoQuiz'), pctv(r.development.listening.videoQuizNow, r.development.listening.videoQuizBefore)],
              [t('exams.report.videosWatched'), r.development.listening.videosWatchedNow]]} />
            <DevCard title={sk('conversation')} rows={[
              [t('exams.report.examNow'), pctv(r.development.conversation.examNow)], [t('exams.report.weeklyAvg'), pctv(r.development.conversation.weeklyAvg)],
              [t('exams.report.tutorSessions'), cmp(r.development.conversation.tutorNow.sessions, r.development.conversation.tutorBefore.sessions)],
              [t('exams.report.tutorMinutes'), cmp(r.development.conversation.tutorNow.minutes, r.development.conversation.tutorBefore.minutes)],
              [t('exams.report.tutorSentences'), cmp(r.development.conversation.tutorNow.sentences, r.development.conversation.tutorBefore.sentences)],
              [t('exams.report.correctionsPer10'), cmp(r.development.conversation.tutorNow.correctionsPer10, r.development.conversation.tutorBefore.correctionsPer10)]]} />
            <DevCard title={sk('pronunciation')} rows={[
              [t('exams.report.examNow'), pctv(r.development.pronunciation.examNow)], [t('exams.report.weeklyAvg'), pctv(r.development.pronunciation.weeklyAvg)],
              [t('exams.report.examBefore'), pctv(r.development.pronunciation.examBefore)], [t('exams.report.tutorPron'), cmp(r.development.pronunciation.tutorNow, r.development.pronunciation.tutorBefore)]]} />
          </div>
        </section>
      )}

      <div className="two-col">
        <section className="card"><h3 className="section-title">💪 {t('exams.report.strengths')}</h3><p data-testid="strengths">{list(r.strengths)}</p>
          <h4>{t('exams.report.needsWork')}</h4><p>{list(r.needsWork)}</p></section>
        <section className="card"><h3 className="section-title">🎯 {t('exams.report.weaknesses')}</h3><p data-testid="weaknesses">{list(r.weaknesses)}</p></section>
      </div>

      {r.recommendations.length > 0 && (
        <section className="card tip-card" data-testid="recommendations">
          <h3 className="section-title">💡 {t('exams.report.recommendations')}</h3>
          <ul className="rec-list">
            {r.recommendations.map((x) => (
              <li key={x.skill}><strong>{sk(x.skill)}:</strong> {pick(x.advice)} <Link to={x.link} className="link">{pick(x.linkLabel)} →</Link></li>
            ))}
          </ul>
        </section>
      )}

      {(r.lessonsToRedo.length > 0 || r.missedWords.length > 0) && (
        <section className="card" data-testid="redo">
          <h3 className="section-title">🔁 {t('exams.report.redo')}</h3>
          <div className="chips-wrap">
            {r.lessonsToRedo.map((l) => (l.type === 'day'
              ? <Link key={`d${l.day}`} to={`/lesson/${l.day}`} className="chip" data-testid="redo-link">📘 {t('exams.report.redoDay', { n: l.day })}</Link>
              : <Link key={`v${l.id}`} to={`/videos/${l.id}`} className="chip" data-testid="redo-link">🎬 {pick(l.title)}</Link>))}
          </div>
          {r.missedWords.length > 0 && (<>
            <h4>{t('exams.report.missedWords')}</h4>
            <div className="chips-wrap">{r.missedWords.map((w) => <span key={w.id} className="chip chip-soft" dir="ltr">{w.en} — {w.ar}</span>)}</div>
            <Link to="/words/review" className="btn btn-ghost btn-sm mt">{t('exams.report.goReview')}</Link>
          </>)}
        </section>
      )}

      {r.reviews.length > 0 && (
        <section className="card" data-testid="report-reviews">
          <h3 className="section-title">🎯 {t('exams.report.reviews')}</h3>
          <p className="hint">{t('exams.report.reviewsHint')}</p>
          {r.reviews.map((x) => (
            <Link key={x.id} to={`/exams/review/${x.id}`} className="history-row"><span className="flex1"><strong>{t('exams.reviewFor', { skill: sk(x.skill) })}</strong> · {t('exams.questionsN', { n: x.count })}</span><span className="chip">{t('exams.startReview')}</span></Link>
          ))}
        </section>
      )}

      <details className="card answers-review">
        <summary className="section-title">📝 {t('exams.report.answers')}</summary>
        {exam.items.map((it) => (
          <div key={it.idx} className="answer-item">
            <span className="chip chip-soft">{sk(it.skill)}</span>
            <ExamItem item={it} value={exam.answers[it.idx]} correct={it.kind === 'speak' ? undefined : it.answer} onChoose={() => {}} onSpeak={() => {}} voice="browser" disabled />
          </div>
        ))}
      </details>
    </div>
  );
}

const pctv = (now, before) => ({ now: now == null ? null : `${now}%`, delta: now != null && before != null ? now - before : null });
const cmp = (now, before) => ({ now: now ?? null, delta: now != null && before != null ? Math.round((now - before) * 10) / 10 : null });

function DevCard({ title, rows }) {
  const { t } = useI18n();
  return (
    <div className="dev-card">
      <strong>{title}</strong>
      <dl>
        {rows.map(([k, v]) => {
          const val = typeof v === 'object' && v !== null ? v : { now: v, delta: null };
          return (
            <div key={k} className="dev-row">
              <dt>{k}</dt>
              <dd dir="ltr">{val.now == null ? <span className="muted">{t('exams.report.noData')}</span> : val.now}
                {val.delta != null && val.delta !== 0 && <span className={`delta ${val.delta > 0 ? 'up' : 'down'}`}>{val.delta > 0 ? '▲' : '▼'} {Math.abs(val.delta)}</span>}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
