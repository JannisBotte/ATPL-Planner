import { SUBJECTS } from '../../domain/syllabus';
import type { SubjectCode } from '../../domain/types';

export default function SubjectPicker({ value, onChange }: { value: SubjectCode[]; onChange: (v: SubjectCode[]) => void }) {
  return (
    <div className="chips" role="group" aria-label="Subjects">
      {SUBJECTS.map((s) => (
        <label key={s.code} className="chip">
          <input
            type="checkbox"
            checked={value.includes(s.code)}
            onChange={(e) => onChange(e.target.checked ? [...value, s.code] : value.filter((c) => c !== s.code))}
            style={{ minHeight: 0 }}
          />
          {s.short}
        </label>
      ))}
    </div>
  );
}
