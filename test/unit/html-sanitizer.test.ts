import { describe, expect, it } from 'vitest';
import { ExchangeError } from '../../src/engine/errors.js';
import { sanitizeEmailHtml } from '../../src/security/html.js';

function expectInvalid(html: string, pattern: RegExp): void {
  try {
    sanitizeEmailHtml(html);
    throw new Error('expected HTML validation error');
  } catch (error) {
    expect(error).toBeInstanceOf(ExchangeError);
    expect((error as ExchangeError).code).toBe('INVALID_ARGUMENT');
    expect((error as ExchangeError).message).toMatch(pattern);
  }
}

describe('sanitizeEmailHtml', () => {
  it('keeps table structure and layout attributes', () => {
    const input =
      '<table border="1" cellpadding="4" cellspacing="0" width="600">' +
      '<colgroup><col width="30"><col width="570"></colgroup>' +
      '<thead><tr><th colspan="2" scope="col">TITLE</th></tr></thead>' +
      '<tbody><tr><td colspan="2" rowspan="2" style="background:#2e75b6">A</td><td>B</td></tr></tbody>' +
      '</table>';

    const output = sanitizeEmailHtml(input);

    expect(output).toContain('colgroup');
    expect(output).toContain('<col width="30"');
    expect(output).toContain('colspan="2"');
    expect(output).toContain('rowspan="2"');
    expect(output).toContain('scope="col"');
    expect(output).toContain('cellpadding="4"');
    expect(output).toContain('width="600"');
    expect(output).toContain('background:#2e75b6');
  });

  it('rejects scripts, event handlers and dangerous URLs instead of dropping them', () => {
    expectInvalid(
      '<p onclick="alert(1)">safe</p><script>alert(1)</script>' +
        '<a href="javascript:alert(1)">link</a><img src="x" onerror="alert(1)">',
      /onclick|script/,
    );
    expectInvalid('<a href="javascript:alert(1)">x</a>', /javascript/);
    expectInvalid('<a href="java\nscript:alert(1)">x</a>', /javascript/);
    expectInvalid('<a href="java&#x09;script:alert(1)">x</a>', /javascript/);
    expectInvalid('<img src="data:image/png;base64,AA==">', /data/);
    expectInvalid('<a href="//example.com/x">x</a>', /协议相对/);
  });

  it('allows relative URLs and anchors', () => {
    const output = sanitizeEmailHtml('<a href="/relative">r</a><a href="#top">a</a>');
    expect(output).toContain('href="/relative"');
    expect(output).toContain('href="#top"');
  });

  it('rejects style blocks, class attributes and comments', () => {
    expectInvalid('<style>.x{color:red}</style><p>hi</p>', /<style>/);
    expectInvalid('<p class="x">hi</p>', /class/);
    expectInvalid('<!-- comment --><p>hi</p>', /HTML 注释/);
  });

  it('accepts a full document and strips its document wrapper', () => {
    const output = sanitizeEmailHtml(
      '<!DOCTYPE html><html><head><title>SECRET TITLE</title><meta charset="utf-8"></head>' +
        '<body><table><tr><td colspan="2">T</td></tr></table></body></html>',
    );

    expect(output).toContain('colspan="2"');
    expect(output).toContain('T');
    expect(output).not.toContain('SECRET TITLE');
  });

  it('rejects style/script blocks even when they are in the document head', () => {
    expectInvalid(
      '<!DOCTYPE html><html><head><title>x</title><style>.x{color:red}</style></head><body><p>x</p></body></html>',
      /<style>/,
    );
    expectInvalid(
      '<!DOCTYPE html><html><head><script>alert(1)</script></head><body><p>x</p></body></html>',
      /<script>/,
    );
  });

  it('rejects a title fragment instead of silently dropping its text', () => {
    expectInvalid('<title>SECRET TITLE</title><p>safe</p>', /<title>/);
  });
});
