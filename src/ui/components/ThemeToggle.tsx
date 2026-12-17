import { setTheme, useTheme } from '../theme';
import Icon from './Icon';

/** Light or dark in one tap, at the top of every page. */
export default function ThemeToggle() {
  const { now } = useTheme();
  const next = now === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      className="ghost theme-toggle"
      onClick={() => setTheme(next)}
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
    >
      <Icon name={now === 'dark' ? 'sun' : 'moon'} />
    </button>
  );
}
