import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import Guide from '../ui/pages/Guide';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'", nbsp: ' ' };

/** The Guide page as plain text: headings, list items and paragraphs on lines of their own. */
const asText = (html: string) =>
  html
    .replace(/<nav[\s\S]*?<\/nav>/g, '')
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<h2[^>]*>/g, '\n\n## ')
    .replace(/<h3[^>]*>/g, '\n### ')
    .replace(/<li[^>]*>/g, '\n- ')
    .replace(/<dt[^>]*>/g, '\n- ')
    .replace(/<dd[^>]*>/g, ': ')
    .replace(/<(p|summary|tr|div|h1|figcaption)[^>]*>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x27|\w+);/g, (m, e: string) => ENTITIES[e] ?? m)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

// After a change to the Guide page: npm run guide
it('the assistant knows the Guide page as it is now (else run: npm run guide)', async () => {
  vi.stubGlobal('location', { origin: 'https://atpl-planner.web.app', hash: '' });
  vi.stubEnv('BASE_URL', '/');
  const text = asText(renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Guide))));
  await expect(
    `/** The Guide page as text, for the assistant. Made by \`npm run guide\`; do not edit by hand. */\nexport const GUIDE = ${JSON.stringify(text).replace(/\\n/g, '\\n\\\n')};\n`,
  ).toMatchFileSnapshot('./guideText.ts');
});
