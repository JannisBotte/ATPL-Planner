/**
 * Streamed responses (Firestore's channel) come as frames: "123\n[[…]]456\n[[…]]".
 * Returns the parsed frames and how much of the text they used.
 */
export function frames(text: string): { items: unknown[]; used: number } {
  const items: unknown[] = [];
  let i = 0;
  const head = /^\s*(\d{1,9})\n/;
  for (;;) {
    const m = head.exec(text.slice(i, i + 16));
    if (!m) break;
    const start = i + m[0].length;
    // the length counts UTF-16 units in some servers and bytes in others: try the stated length, then find the end
    let end = start + +m[1];
    let chunk = text.slice(start, end);
    let ok = false;
    try {
      items.push(JSON.parse(chunk));
      ok = true;
    } catch {
      const next = text.slice(start).search(/\n?\d{1,9}\n\[/);
      if (next > 0) {
        end = start + next;
        chunk = text.slice(start, end);
        try {
          items.push(JSON.parse(chunk));
          ok = true;
        } catch {
          // incomplete
        }
      }
    }
    if (!ok) break;
    i = end;
  }
  return { items, used: i };
}
