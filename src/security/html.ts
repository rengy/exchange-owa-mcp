import sanitizeHtml from 'sanitize-html';

const ALLOWED_TAGS = [
  'a',
  'b',
  'blockquote',
  'br',
  'caption',
  'code',
  'col',
  'colgroup',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'img',
  'li',
  'ol',
  'p',
  'pre',
  'span',
  'strong',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
];

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ['href', 'title', 'target'],
    img: ['src', 'alt', 'width', 'height'],
    table: ['border', 'cellpadding', 'cellspacing', 'width', 'height', 'align', 'bgcolor', 'role'],
    caption: ['align', 'valign'],
    colgroup: ['span', 'width', 'align', 'valign'],
    col: ['span', 'width', 'align', 'valign'],
    thead: ['align', 'valign', 'bgcolor'],
    tbody: ['align', 'valign', 'bgcolor'],
    tfoot: ['align', 'valign', 'bgcolor'],
    tr: ['align', 'valign', 'bgcolor', 'height'],
    td: ['colspan', 'rowspan', 'width', 'height', 'align', 'valign', 'bgcolor', 'nowrap'],
    th: ['colspan', 'rowspan', 'width', 'height', 'align', 'valign', 'bgcolor', 'nowrap', 'scope'],
    '*': ['style'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'cid'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  nonTextTags: ['script', 'style', 'textarea', 'option', 'title'],
};

function extractBody(html: string): string {
  const body = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(html);
  return body ? (body[1] ?? '') : html;
}

export function sanitizeEmailHtml(html: string): string {
  // Full HTML documents are supported: only the body is sent, and head/title
  // content (which is not visible email body) must not leak into the output.
  return sanitizeHtml(extractBody(html), OPTIONS);
}
