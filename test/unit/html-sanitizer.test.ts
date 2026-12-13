import { describe, expect, it } from 'vitest';
import { sanitizeEmailHtml } from '../../src/security/html.js';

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

  it('still removes scripts, event handlers and dangerous URLs', () => {
    const output = sanitizeEmailHtml(
      '<p onclick="alert(1)">safe</p><script>alert(1)</script>' +
        '<a href="javascript:alert(1)">link</a><img src="x" onerror="alert(1)">',
    );

    expect(output).toContain('safe');
    expect(output).not.toContain('<script');
    expect(output).not.toContain('onclick');
    expect(output).not.toContain('onerror');
    expect(output).not.toContain('javascript:');
  });

  it('extracts the body from a full document and does not leak title/head', () => {
    const output = sanitizeEmailHtml(
      '<!DOCTYPE html><html><head><title>SECRET TITLE</title><style>.x{color:red}</style></head>' +
        '<body style="margin:0"><table><tr><td colspan="2">T</td></tr></table></body></html>',
    );

    expect(output).toContain('colspan="2"');
    expect(output).toContain('T');
    expect(output).not.toContain('SECRET TITLE');
    expect(output).not.toContain('color:red');
  });

  it('drops title text from a malformed fragment as well', () => {
    const output = sanitizeEmailHtml('<title>SECRET TITLE</title><p>safe</p>');
    expect(output).toContain('safe');
    expect(output).not.toContain('SECRET TITLE');
  });
});
