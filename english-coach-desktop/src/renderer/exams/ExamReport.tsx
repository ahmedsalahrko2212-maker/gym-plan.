import { Link } from 'react-router-dom';
import type { ExamDto, Skill } from '../../shared/exams';
import { useApp } from '../lib/settings';
import Icon from '../components/Icon';
import { SkillBars, CompareBars } from '../components/Charts';
import ExamItem from './ExamItem';

type DevVal = { now: string | number | null; delta: number | null };
const pctv = (now: number | null, before?: number | null): DevVal => ({ now: now == null ? null : `${now}%`, delta: now != null && before != null ? now - before : null });
const cmp = (now: number | null, before: number | null): DevVal => ({ now: now ?? null, delta: now != null && before != null ? Math.round((now - before) * 10) / 10 : null });

/** Report of a submitted exam: result, skills with pass line, monthly comparison + development, advice, lessons to redo, reviews, answers. */
export default function ExamReport({ exam }: { exam: ExamDto }) {
  const { t, fmt, lang } = useApp();
  const r = exam.report!;
  const sk = (s: string) => t(`exams.skills.${s}`);
  const list = (xs: Skill[]) => (xs.length ? xs.map(sk).join(lang === 'ar' ? '، ' : ', ') : t('exams.report.none'));
  const d = r.development;

  return (
    <div className="exam-report viz-root" data-testid="exam-report">
      <section className={`card report-hero ${r.passed ? 'pass' : 'fail'}`}>
        <div className="hero-score" dir="ltr" data-testid="report-overall">{fmt(r.overall)}%</div>
        <div>
          <div className={`res big ${r.passed ? 'ok' : 'bad'}`} data-testid="report-result">{r.passed ? t('exams.report.passed') : t('exams.report.failed')}</div>
          <p className="muted small">{t('exams.report.rules', { o: r.rules.overall, s: r.rules.skill })}</p>
        </div>
      </section>

      {r.type === 'monthly' && (r.promotion
        ? <div className="alert alert-ok big-alert" data-testid="promotion">{t('exams.report.promoted', { from: r.promotion.from.title[lang], to: r.promotion.to.title[lang] })}</div>
        : (r.notReadyBecause?.length ?? 0) > 0 && <div className="alert alert-warn" data-testid="not-ready">{t('exams.report.notReady', { list: r.notReadyBecause!.map((x) => (x === 'overall' ? t('exams.report.overallReason') : sk(x))).join(lang === 'ar' ? '، ' : ', ') })}</div>)}

      <section className="card">
        <h2 className="card-title"><Icon name="chart" /> {t('exams.report.skills')}</h2>
        <SkillBars passValue={r.rules.skill} passLabel={t('exams.passLine', { n: r.rules.skill })}
          rows={r.sections.map((s) => ({ key: s.skill, label: sk(s.skill), value: s.assessed ? s.score : null, status: s.status, statusLabel: t(`exams.report.${s.status}`) }))} />
      </section>

      {r.comparison && (
        <section className="card" data-testid="comparison">
          <h2 className="card-title">📈 {t('exams.report.comparison')}</h2>
          {r.comparison.previous
            ? <CompareBars legend={[t('exams.report.previousMonth'), t('exams.report.thisMonth')]} rows={r.comparison.skills.map((s) => ({ key: s.skill, label: sk(s.skill), before: s.before, now: s.now, delta: s.delta }))} />
            : <p className="muted">{t('exams.report.firstMonthly')}</p>}
        </section>
      )}

      {d && (
        <section className="card" data-testid="development">
          <h2 className="card-title">🌱 {t('exams.report.development')}</h2>
          <div className="dev-grid">
            <DevCard title={sk('listening')} rows={[
              [t('exams.report.examNow'), pctv(d.listening.examNow)], [t('exams.report.weeklyAvg'), pctv(d.listening.weeklyAvg)],
              [t('exams.report.examBefore'), pctv(d.listening.examBefore)], [t('exams.report.videoQuiz'), pctv(d.listening.videoQuizNow, d.listening.videoQuizBefore)],
              [t('exams.report.videosWatched'), { now: d.listening.videosWatchedNow, delta: null }]]} />
            <DevCard title={sk('conversation')} rows={[
              [t('exams.report.examNow'), pctv(d.conversation.examNow)], [t('exams.report.weeklyAvg'), pctv(d.conversation.weeklyAvg)],
              [t('exams.report.tutorSessions'), cmp(d.conversation.tutorNow.sessions, d.conversation.tutorBefore.sessions)],
              [t('exams.report.tutorMinutes'), cmp(d.conversation.tutorNow.minutes, d.conversation.tutorBefore.minutes)],
              [t('exams.report.tutorSentences'), cmp(d.conversation.tutorNow.sentences, d.conversation.tutorBefore.sentences)],
              [t('exams.report.correctionsPer10'), cmp(d.conversation.tutorNow.correctionsPer10, d.conversation.tutorBefore.correctionsPer10)]]} />
            <DevCard title={sk('pronunciation')} rows={[
              [t('exams.report.examNow'), pctv(d.pronunciation.examNow)], [t('exams.report.weeklyAvg'), pctv(d.pronunciation.weeklyAvg)],
              [t('exams.report.examBefore'), pctv(d.pronunciation.examBefore)], [t('exams.report.tutorPron'), cmp(d.pronunciation.tutorNow, d.pronunciation.tutorBefore)]]} />
          </div>
        </section>
      )}

      <div className="two-col">
        <section className="card"><h2 className="card-title">💪 {t('exams.report.strengths')}</h2><p data-testid="strengths">{list(r.strengths)}</p>
          <h3 className="small muted">{t('exams.report.needsWork')}</h3><p>{list(r.needsWork)}</p></section>
        <section className="card"><h2 className="card-title">🎯 {t('exams.report.weaknesses')}</h2><p data-testid="weaknesses">{list(r.weaknesses)}</p>
          {r.notAssessed.length > 0 && <><h3 className="small muted">{t('exams.report.not_assessed')}</h3><p>{list(r.notAssessed)}</p></>}</section>
      </div>

      {r.recommendations.length > 0 && (
        <section className="card tip-card" data-testid="recommendations">
          <h2 className="card-title">💡 {t('exams.report.recommendations')}</h2>
          <ul className="rec-list">
            {r.recommendations.map((x) => <li key={x.skill}><strong>{sk(x.skill)}:</strong> {x.advice[lang]} <Link to={x.link} className="link">{x.linkLabel[lang]} →</Link></li>)}
          </ul>
        </section>
      )}

      {(r.lessonsToRedo.length > 0 || r.missedWords.length > 0) && (
        <section className="card" data-testid="redo">
          <h2 className="card-title">🔁 {t('exams.report.redo')}</h2>
          <div className="row">
            {r.lessonsToRedo.map((l) => (l.type === 'day'
              ? <Link key={`d${l.day}`} to={`/lessons/${l.day}`} className="tab-chip" data-testid="redo-link">📘 {t('exams.report.redoDay', { n: l.day })}</Link>
              : <Link key={`v${l.id}`} to={`/videos/${l.id}`} className="tab-chip" data-testid="redo-link">🎬 {l.title[lang]}</Link>))}
          </div>
          {r.missedWords.length > 0 && (<>
            <h3 className="small muted mt">{t('exams.report.missedWords')}</h3>
            <div className="row" data-testid="missed-words">{r.missedWords.map((w) => <span key={w.id} className="tag" dir="ltr">{w.en} — {w.ar}</span>)}</div>
            <Link to="/words/review" className="btn btn-ghost btn-sm mt">{t('exams.report.goReview')}</Link>
          </>)}
        </section>
      )}

      {r.reviews.length > 0 && (
        <section className="card" data-testid="report-reviews">
          <h2 className="card-title">🎯 {t('exams.report.reviews')}</h2>
          <p className="hint">{t('exams.report.reviewsHint')}</p>
          <ul className="history-list">
            {r.reviews.map((x) => (
              <li key={x.id}><Link to={`/exams/review/${x.id}`} className="history-row" data-testid="report-review-link"><span className="flex1"><strong>{t('exams.reviewFor', { skill: sk(x.skill) })}</strong> <small className="muted">· {t('exams.questionsN', { n: x.count })}</small></span><span className="tag tag-next">{t('exams.startReview')}</span></Link></li>
            ))}
          </ul>
        </section>
      )}

      <details className="card answers-review" data-testid="answers-review">
        <summary className="card-title">📝 {t('exams.report.answers')}</summary>
        {exam.items.map((it) => (
          <div key={it.idx} className="answer-item">
            <span className="tag">{sk(it.skill)}</span>
            <ExamItem item={it} value={exam.answers[it.idx]} correct={it.kind === 'speak' ? undefined : it.answer} onChoose={() => {}} voice={exam.speech} disabled />
          </div>
        ))}
      </details>
    </div>
  );
}

function DevCard({ title, rows }: { title: string; rows: [string, DevVal][] }) {
  const { t } = useApp();
  return (
    <div className="dev-card">
      <strong>{title}</strong>
      <dl>
        {rows.map(([k, v]) => (
          <div key={k} className="dev-row">
            <dt>{k}</dt>
            <dd dir="ltr">{v.now == null ? <span className="muted">{t('exams.report.noData')}</span> : v.now}
              {v.delta != null && v.delta !== 0 && <span className={`delta ${v.delta > 0 ? 'up' : 'down'}`}>{v.delta > 0 ? '▲' : '▼'} {Math.abs(v.delta)}</span>}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
