import { Fragment, useMemo, useState } from 'react';
import { fmtDate, today } from '../../domain/dates';
import { PASS_MARK, SAFE_MARK, SUBJECT, SUBJECTS } from '../../domain/syllabus';
import type { SubjectCode, SubjectStatus } from '../../domain/types';
import { buildModel, coverageOf } from '../../engine/model';
import { weakTopics } from '../../engine/insights';
import { subjectStatusOn } from '../../engine/phases';
import { useStore } from '../../store/useStore';
import Hero from '../components/Hero';
import { usePlanner } from '../hooks';

const pct = (v: number | null) => (v == null ? '–' : `${Math.round(v)} %`);
const cls = (v: number | null) => (v == null ? '' : v < PASS_MARK ? 'bad' : v >= SAFE_MARK ? 'ok' : 'warn');

export default function Subjects() {
  const s = usePlanner();
  const setStatus = useStore((x) => x.setSubjectStatus);
  const m = useMemo(() => buildModel(s, null), [s]);
  const ft = useMemo(() => buildModel(s, null, 'freetas'), [s]);
  const [open, setOpen] = useState<SubjectCode | null>(null);
  const weak = useMemo(() => weakTopics(s, 5, m), [s, m]);
  const seen = SUBJECTS.reduce((a, x) => a + m.subjects[x.code].seen, 0);
  const total = SUBJECTS.reduce((a, x) => a + m.subjects[x.code].total, 0);
  const ready = SUBJECTS.filter((x) => {
    const sm = m.subjects[x.code];
    return (
      sm.seen >= sm.total * s.settings.coverageTarget * 0.95 &&
      (sm.score ?? 0) >= SAFE_MARK &&
      sm.mocks.slice(-2).length === 2 &&
      sm.mocks.slice(-2).every((k) => k.pct >= SAFE_MARK)
    );
  }).length;
  return (
    <main>
      <Hero>
        <h1>Progress</h1>
        <p className="lede">
          Set each subject to <b>Finished</b>, <b>In class now</b> or <b>To come</b>; open a subject for its topics.{' '}
          <b>{Math.round(seen)}</b> of {total} ATPLQ questions seen ({Math.round((seen / Math.max(1, total)) * 100)} %) · {ready} of 13
          subjects exam-ready
        </p>
      </Hero>
      <section className="kpis">
        <div className="kpi">
          <b>{s.logs.reduce((a, l) => a + l.questions, 0)}</b>
          <span>questions saved</span>
        </div>
        <div className="kpi">
          <b>
            {Object.values(m.topics).filter((t) => t.seen > 0).length} / {Object.keys(m.topics).length}
          </b>
          <span>topics started</span>
        </div>
        <div className="kpi">
          <b>{ready} / 13</b>
          <span>exam-ready (≥ 85 % in sets and last 2 mocks)</span>
        </div>
      </section>
      {weak.length > 0 && (
        <section className="card">
          <h2>Needs work</h2>
          <p className="sm mut">Your lowest recent scores. The plan brings these back as reviews and wrong-answer sets.</p>
          <ul className="weak">
            {weak.map((w) => (
              <li key={w.id}>
                <b className={cls(w.score)}>{w.score} %</b>
                <span>
                  <b>{SUBJECT[w.subject].short}</b> {w.id} {w.title}
                </span>
                <span className="sm mut">{w.lastPractice ? `last ${fmtDate(w.lastPractice)}` : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="card" style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Subject</th>
              <th>In class</th>
              <th>ATPLQ seen</th>
              <th className="r">Score</th>
              <th className="r">FreeTAS</th>
              <th className="r">Mocks</th>
              <th className="r">Last practised</th>
            </tr>
          </thead>
          <tbody>
            {SUBJECTS.map((x) => {
              const sm = m.subjects[x.code];
              const f = ft.subjects[x.code];
              const st = s.subjectStatus[x.code] ?? subjectStatusOn(s, x.code, today());
              return (
                <Fragment key={x.code}>
                  <tr>
                    <td>
                      <button className="link" onClick={() => setOpen(open === x.code ? null : x.code)} aria-expanded={open === x.code}>
                        <b>{x.short}</b>
                      </button>{' '}
                      <span className="sm mut">
                        {x.code} {x.name}
                      </span>
                    </td>
                    <td>
                      <select
                        value={st}
                        onChange={(e) => setStatus(x.code, e.target.value as SubjectStatus)}
                        aria-label={`${x.short} status`}
                      >
                        <option value="notStarted">To come</option>
                        <option value="inClass">In class now</option>
                        <option value="finished">Finished</option>
                      </select>
                    </td>
                    <td>
                      <div className="barx" title={`${Math.round(sm.seen)} of ${sm.total}`}>
                        <i style={{ width: `${(sm.seen / Math.max(1, sm.total)) * 100}%` }} />
                      </div>
                      <span className="sm mut">
                        {Math.round(sm.seen)} / {sm.total}
                      </span>
                    </td>
                    <td className={`r ${cls(sm.score)}`}>
                      <b>{pct(sm.score)}</b>
                    </td>
                    <td className={`r ${cls(f.score)}`}>{f.seen ? `${Math.round(f.seen)} · ${pct(f.score)}` : '–'}</td>
                    <td className="r">
                      {sm.mocks.length ? `${sm.mocks.length} · best ${Math.max(...sm.mocks.map((k) => k.pct))} %` : '–'}
                    </td>
                    <td className="r">{sm.lastPractice ? fmtDate(sm.lastPractice) : '–'}</td>
                  </tr>
                  {open === x.code && (
                    <tr>
                      <td colSpan={7}>
                        <table>
                          <thead>
                            <tr>
                              <th>Topic</th>
                              <th>Seen</th>
                              <th className="r">Score</th>
                              <th className="r">Open wrong</th>
                              <th className="r">Last</th>
                            </tr>
                          </thead>
                          <tbody>
                            {x.topics.map((t) => {
                              const tm = m.topics[t.id];
                              return (
                                <tr key={t.id}>
                                  <td>
                                    <b>{t.id}</b> {t.title}
                                  </td>
                                  <td>
                                    <div className="barx">
                                      <i style={{ width: `${coverageOf(tm) * 100}%` }} />
                                    </div>
                                    <span className="sm mut">
                                      {Math.round(tm.seen)} / {tm.total}
                                    </span>
                                  </td>
                                  <td className={`r ${cls(tm.score)}`}>{pct(tm.score)}</td>
                                  <td className="r">{tm.wrongOpen || '–'}</td>
                                  <td className="r">{tm.lastPractice ? fmtDate(tm.lastPractice) : '–'}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className="sm mut">
        Exam-ready: {Math.round(s.settings.coverageTarget * 100)} % of the ATPLQ filter seen, the last 3 sets and the last 2 mocks at 85 %
        or more. The pass mark is 75 %; the rest is your margin. Question totals are estimates until the extension reads ATPLQ, or you enter
        them under Settings.
      </p>
    </main>
  );
}
