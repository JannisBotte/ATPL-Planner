import { useEffect, useRef } from 'react';
import { useStore } from '../../store/useStore';
import { BREAK_MIN, breakDue, goalReached, useTimer } from '../timer';

/**
 * While the set timer runs and the app is in the background (you are on ATPLQ or FreeTAS),
 * a notification says when a break is due and when it is over. Only if notifications are
 * already allowed (Settings › Reminders); it never asks for permission itself.
 */
export default function TimerNudge() {
  const timer = useTimer((s) => s.timer);
  const every = useStore((s) => s.settings.timerBreaks ?? 50);
  const told = useRef(new Set<string>());
  useEffect(() => {
    if (!timer || typeof Notification === 'undefined' || !('serviceWorker' in navigator)) return;
    const check = () => {
      if (Notification.permission !== 'granted' || document.visibilityState === 'visible') return;
      const now = Date.now();
      let key = '';
      let title = '';
      let body = '';
      if (timer.breakUntil != null) {
        if (now >= timer.breakUntil) [key, title, body] = [`end:${timer.breakUntil}`, 'Break over', 'Back to your set when you are ready.'];
      } else if (goalReached(timer, now)) {
        [key, title, body] = [
          `goal:${timer.taskId}:${timer.startedAt}`,
          `${timer.goalMin} minutes done`,
          useStore.getState().plans[timer.date]?.tasks.some((t) => t.id === timer.taskId && t.timed)
            ? 'The exam would end now. Finish the open questions, then read the explanations.'
            : 'Today counts. Stop here, or keep going while it runs.',
        ];
      } else if (every > 0 && breakDue(timer, now, every)) {
        const len = BREAK_MIN[every as 25 | 50];
        [key, title, body] = [
          `due:${timer.taskId}:${timer.blockFrom ?? 0}`,
          `Time for a ${len} min break`,
          `${every} min of focus done. Open the planner to start the break.`,
        ];
      }
      if (!key || told.current.has(key)) return;
      told.current.add(key);
      navigator.serviceWorker.ready
        .then((r) => r.showNotification(title, { body, tag: 'atpl-timer', data: { url: '#/' } }))
        .catch(() => {});
    };
    check();
    const id = setInterval(check, 15000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [timer, every]);
  return null;
}
