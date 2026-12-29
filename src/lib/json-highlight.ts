// SPDX-License-Identifier: Apache-2.0

/** One pass over the text, so a rule can never match inside markup another rule added. */
const TOKEN =
  /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|(-?\b\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\b)/g;

const COLORS = {
  key: 'text-[var(--im-primary)]',
  string: 'text-emerald-700 dark:text-emerald-400',
  number: 'text-amber-700 dark:text-amber-400',
  literal: 'text-blue-700 dark:text-blue-400',
};

function span(kind: keyof typeof COLORS, text: string) {
  return `<span class="${COLORS[kind]}">${text}</span>`;
}

/** Returns HTML-escaped markup for a JSON (or plain text) response body. */
export function highlightJson(source: string): string {
  const escaped = source
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return escaped.replace(TOKEN, (_match, str, colon, literal, num) => {
    if (str) return colon ? span('key', str) + colon : span('string', str);
    return literal ? span('literal', literal) : span('number', num);
  });
}
