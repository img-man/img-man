// SPDX-License-Identifier: Apache-2.0
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { highlightJson } from '@/lib/json-highlight';

function render(source: string) {
  const el = document.createElement('code');
  el.innerHTML = highlightJson(source);
  return el;
}

describe('highlightJson', () => {
  const source = JSON.stringify(
    { error: 'AUTH_REQUIRED', count: 600, ok: false, note: 'true 42 <b>&</b>', ratio: -1.5e-3, none: null },
    null,
    2,
  );

  it('shows exactly the original text, with no markup leaking into it', () => {
    expect(render(source).textContent).toBe(source);
  });

  it('never nests spans or creates elements from the response', () => {
    const el = render(source);
    expect(el.querySelector('span span')).toBeNull();
    expect(el.querySelector('b')).toBeNull();
  });

  it('colours each token by type', () => {
    const spans = [...render(source).querySelectorAll('span')];
    const classOf = (text: string) => spans.find((s) => s.textContent === text)?.className;
    expect(classOf('"error"')).toContain('im-primary');
    expect(classOf('"AUTH_REQUIRED"')).toContain('emerald');
    expect(classOf('600')).toContain('amber');
    expect(classOf('-0.0015')).toContain('amber');
    expect(classOf('false')).toContain('blue');
    expect(classOf('null')).toContain('blue');
  });
});
