import { learnSwitches } from '../../engine/habits';
import { paceBasis, paceFor } from '../../engine/pace';
import { SUBJECT } from '../../domain/syllabus';
import type { Task } from '../../domain/types';
import { useStore } from '../../store/useStore';

const each = (minutes: number) => {
  const s = Math.max(5, Math.round((minutes * 60) / 5) * 5);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`;
};

/** Why a set takes as long as it says: the time per question and what it was learned from. */
export default function PaceLine({ task }: { task: Task }) {
  const state = useStore();
  if (task.mode === 'mock' || task.mode === 'preview' || !task.questions || !task.minutes) return null;
  const learned = learnSwitches(state).pace && paceFor(state, task) != null;
  const basis = learned ? paceBasis(state, task) : null;
  const what =
    basis?.level === 'subtopic'
      ? `your pace in ${task.subtopics!.length > 1 ? 'these subtopics' : 'this subtopic'}`
      : basis?.level === 'topic'
        ? `your pace in ${task.topics.length > 1 ? 'these topics' : 'this topic'}`
        : basis
          ? `your pace in ${SUBJECT[task.subject].short}`
          : '';
  return (
    <>
      {' '}
      <b>Time:</b> about {each(task.minutes / task.questions)} a question,{' '}
      {basis
        ? `${what} (${basis.questions} timed questions).`
        : learned
          ? 'your pace over all subjects, as nothing is timed here yet.'
          : 'from the exam’s time per question and your speed setting.'}
    </>
  );
}
