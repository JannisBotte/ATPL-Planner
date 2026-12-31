import { describe, expect, it } from 'vitest';
import { topicSpans } from './labels';

describe('topicSpans', () => {
  it('shortens three or more topics in a row', () => {
    expect(topicSpans(['050-01', '050-02', '050-03', '050-04'])).toEqual(['050-01 to 050-04']);
    expect(topicSpans(['050-01', '050-02', '050-04', '050-05', '050-06'])).toEqual(['050-01', '050-02', '050-04 to 050-06']);
    expect(topicSpans(['021-09', '021-06', '021-13'])).toEqual(['021-09', '021-06', '021-13']);
    expect(topicSpans([])).toEqual([]);
  });
});
