import sanitizeHtml from 'sanitize-html';
import { ExchangeError } from '../engine/errors.js';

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

const ALLOWED_ATTRIBUTES: Record<string, string[]> = {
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
};

const ALLOWED_SCHEMES = ['http', 'https', 'mailto', 'cid'];

const FULL_DOCUMENT_WRAPPERS = new Set(['html', 'head', 'body', 'meta', 'title']);

export const HTML_BODY_NOTE = [
  'HTML 正文规范（不符合会返回 INVALID_ARGUMENT，不会静默过滤）：',
  '- 允许标签：a/b/blockquote/br/caption/code/col/colgroup/div/em/h1-h6/hr/i/img/li/ol/p/pre/span/strong/table/tbody/td/tfoot/th/thead/tr/u/ul；',
  '- 允许属性：所有标签可用 style；a 可用 href/title/target；img 可用 src/alt/width/height；table 可用 border/cellpadding/cellspacing/width/height/align/bgcolor/role；caption 可用 align/valign；colgroup/col 可用 span/width/align/valign；thead/tbody/tfoot 可用 align/valign/bgcolor；tr 可用 align/valign/bgcolor/height；td/th 可用 colspan/rowspan/width/height/align/valign/bgcolor/nowrap，th 另可用 scope；',
  '- 禁止 <style>、<script>、class、id、on* 事件属性、HTML 注释及白名单外的标签与属性；',
  '- href/src 仅允许 http/https/mailto/cid 及相对地址/#锚点，禁止 javascript:、data: 与 // 开头的协议相对地址；',
  '- 样式须写在元素的内联 style 属性上（字体、字号放在包裹元素上）；完整 HTML 文档只取 <body> 正文，html/head/body/meta/title 包装及其属性会被忽略，但 <head> 中的 <style>/<script> 仍会被拒绝。',
].join('\n');

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: ALLOWED_ATTRIBUTES,
  allowedSchemes: ALLOWED_SCHEMES,
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
  nonTextTags: ['script', 'style', 'textarea', 'option', 'title'],
};

function extractBody(html: string): string {
  const body = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/i.exec(html);
  return body ? (body[1] ?? '') : html;
}

function disallowedUrlReason(value: string): string | undefined {
  // Browsers ignore ASCII control characters and whitespace inside a scheme
  // (e.g. "java\nscript:"); normalize before checking so such values are not
  // silently stripped by sanitize-html after validation.
  const normalized = value.replace(/\s+/g, '').replaceAll('\u0000', '').replaceAll('\u007f', '');
  if (normalized.startsWith('//')) {
    return '协议相对地址 //';
  }
  const match = /^([a-z][a-z0-9+.-]*):/i.exec(normalized);
  if (match?.[1] && !ALLOWED_SCHEMES.includes(match[1].toLowerCase())) {
    return `协议 ${match[1]}`;
  }
  return undefined;
}

function validateHtml(html: string): string[] {
  const violations = new Set<string>();
  if (html.includes('<!--')) {
    violations.add('HTML 注释');
  }

  const isFullDocument = /<body\b[^>]*>/i.test(html);
  sanitizeHtml(html, {
    ...OPTIONS,
    onOpenTag(name, attribs) {
      const tag = name.toLowerCase();
      if (isFullDocument && FULL_DOCUMENT_WRAPPERS.has(tag)) {
        return;
      }
      if (!ALLOWED_TAGS.includes(tag)) {
        violations.add(`不允许的标签 <${tag}>`);
        return;
      }
      const tagAttributes = ALLOWED_ATTRIBUTES[tag] ?? [];
      for (const [rawName, value] of Object.entries(attribs)) {
        const attr = rawName.toLowerCase();
        if (attr !== 'style' && !tagAttributes.includes(attr)) {
          violations.add(`不允许的属性 ${attr}（<${tag}>）`);
          continue;
        }
        if (attr === 'href' || attr === 'src') {
          const reason = disallowedUrlReason(value);
          if (reason) {
            violations.add(`不允许的 URL 协议（${attr}：${reason}）`);
          }
        }
      }
    },
  });
  return [...violations];
}

export function sanitizeEmailHtml(html: string): string {
  const violations = validateHtml(html);
  if (violations.length > 0) {
    const listed = violations.slice(0, 12).join('、');
    const suffix = violations.length > 12 ? ' 等' : '';
    throw new ExchangeError(
      'INVALID_ARGUMENT',
      `HTML 正文不符合规范：${listed}${suffix}。请按规范重新调整正文后重试。\n${HTML_BODY_NOTE}`,
    );
  }
  // Full HTML documents are supported: only the body is sent, and head/title
  // content (which is not visible email body) must not leak into the output.
  return sanitizeHtml(extractBody(html), OPTIONS);
}
