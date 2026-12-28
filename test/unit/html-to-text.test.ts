import { describe, expect, it } from 'vitest';
import { htmlToText } from '../../src/engine/ews/html-to-text.js';

describe('htmlToText', () => {
  it('renders headings, paragraphs, links and images', () => {
    const output = htmlToText(
      '<h1>Title</h1><h2>Sub</h2>' +
        '<p>Hello <b>world</b> &amp; <a href="https://example.com">link</a></p>' +
        '<img src="x.png" alt="photo"><a href="mailto:a@b.com">mail</a>',
    );
    expect(output).toBe(
      'TITLE\n\nSUB\n\nHello world & link [https://example.com]\n\nphoto [x.png]mail [a@b.com]',
    );
  });

  it('renders lists, tables, blockquotes and preformatted text', () => {
    expect(
      htmlToText(
        '<ul><li>one</li><li>two<ul><li>nested</li></ul></li></ul>' +
          '<ol><li>first</li><li>second</li></ol>',
      ),
    ).toBe(' * one\n * two\n   * nested\n\n 1. first\n 2. second');
    expect(htmlToText('<table><tr><td>A</td><td>B</td></tr><tr><td>1</td><td>2</td></tr></table>')).toBe(
      'AB12',
    );
    expect(htmlToText('<blockquote>quote <i>em</i></blockquote><hr><pre>line1\n  line2</pre>')).toBe(
      '> quote em\n\n----------------------------------------\n\nline1\n  line2',
    );
  });

  it('drops scripts, styles, document head and comments while preserving spacing', () => {
    const output = htmlToText(
      '<html><head><title>Title</title><style>.x{color:red}</style></head>' +
        '<body><p>safe<!-- comment -->\u3000line</p><script>alert(1)</script></body></html>',
    );
    expect(output).toBe('safe\u3000line');
    expect(output).not.toContain('alert');
    expect(output).not.toContain('color:red');
  });
});
