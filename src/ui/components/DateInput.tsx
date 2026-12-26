import { useEffect, useState } from 'react';
import { isISODate } from '../../domain/dates';
import type { ISODate } from '../../domain/types';

/** A year typed digit by digit passes through 0002, 0020 and 0202. */
const whole = (v: string) => isISODate(v) && v >= '2000-01-01' && v < '2100-01-01';

/**
 * A date field that only ever hands on a whole date: while it is empty or half typed nothing changes, and on
 * leaving it the last date is back.
 */
export default function DateInput({
  value,
  onChange,
  label,
  ...rest
}: {
  value: ISODate;
  onChange: (v: ISODate) => void;
  label?: string;
  min?: ISODate;
  max?: ISODate;
}) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      type="date"
      aria-label={label}
      {...rest}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        if (whole(e.target.value)) onChange(e.target.value);
      }}
      onBlur={() => setText(value)}
    />
  );
}
