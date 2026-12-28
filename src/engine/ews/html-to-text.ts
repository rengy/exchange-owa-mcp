import { parseDocument } from 'htmlparser2';

interface HtmlNode {
  type: string;
  name?: string;
  data?: string;
  attribs?: Record<string, string>;
  children?: HtmlNode[];
}

interface RenderContext {
  listDepth: number;
  uppercase: boolean;
}

class TextBuilder {
  private value = '';

  appendInline(text: string, uppercase = false): void {
    let normalized = text.replace(/[ \t\r\n\f]+/g, ' ');
    if (uppercase) normalized = normalized.toUpperCase();
    if (!normalized) return;
    if (this.value.length === 0 || this.value.endsWith('\n')) {
      normalized = normalized.replace(/^ +/, '');
    }
    if (this.value.endsWith(' ') && normalized.startsWith(' ')) {
      normalized = normalized.slice(1);
    }
    if (normalized) this.value += normalized;
  }

  appendRaw(text: string): void {
    this.value += text;
  }

  breakLines(count: number): void {
    this.value = this.value.replace(/[ \t]+$/, '');
    const trailing = /\n*$/.exec(this.value)?.[0].length ?? 0;
    if (trailing < count) this.value += '\n'.repeat(count - trailing);
  }

  finish(): string {
    return this.value
      .replace(/^\n+|\n+$/g, '')
      .split('\n')
      .map((line) => line.replace(/[ \t]+$/, ''))
      .join('\n');
  }
}

function renderChildren(node: HtmlNode, ctx: RenderContext, builder: TextBuilder): void {
  for (const child of node.children ?? []) {
    renderNode(child, ctx, builder);
  }
}

function rawText(node: HtmlNode): string {
  if (node.type === 'text') return node.data ?? '';
  return (node.children ?? []).map(rawText).join('');
}

function renderList(node: HtmlNode, ctx: RenderContext, builder: TextBuilder, ordered: boolean): void {
  const depth = ctx.listDepth;
  builder.breakLines(1);
  let index = 0;
  for (const child of node.children ?? []) {
    if (child.type !== 'tag' || child.name?.toLowerCase() !== 'li') continue;
    index += 1;
    builder.breakLines(1);
    const marker = ordered ? `${index}. ` : '* ';
    const indent = ' '.repeat(depth === 0 ? 1 : depth * 3);
    builder.appendRaw(`${indent}${marker}`);
    for (const grandChild of child.children ?? []) {
      const name = grandChild.name?.toLowerCase();
      if (grandChild.type === 'tag' && (name === 'ul' || name === 'ol')) {
        renderList(grandChild, { ...ctx, listDepth: depth + 1 }, builder, name === 'ol');
      } else {
        renderNode(grandChild, ctx, builder);
      }
    }
  }
  if (depth === 0) builder.breakLines(2);
}

function renderNode(node: HtmlNode, ctx: RenderContext, builder: TextBuilder): void {
  if (node.type === 'text') {
    builder.appendInline(node.data ?? '', ctx.uppercase);
    return;
  }
  if (node.type !== 'tag') return;

  const name = node.name?.toLowerCase() ?? '';
  switch (name) {
    case 'script':
    case 'style':
    case 'head':
    case 'title':
    case 'noscript':
      return;
    case 'br':
      builder.appendRaw('\n');
      return;
    case 'hr':
      builder.breakLines(2);
      builder.appendRaw('----------------------------------------');
      builder.breakLines(2);
      return;
    case 'img': {
      const src = node.attribs?.src ?? '';
      const alt = node.attribs?.alt ?? '';
      const image = alt && src ? `${alt} [${src}]` : src ? `[${src}]` : alt;
      builder.appendInline(image, ctx.uppercase);
      return;
    }
    case 'a': {
      renderChildren(node, ctx, builder);
      const href = (node.attribs?.href ?? '').trim();
      if (href && !href.startsWith('#')) {
        const display = href.startsWith('mailto:') ? href.slice(7) : href;
        builder.appendInline(` [${display}]`);
      }
      return;
    }
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      builder.breakLines(2);
      renderChildren(node, { ...ctx, uppercase: true }, builder);
      builder.breakLines(2);
      return;
    case 'p':
      builder.breakLines(2);
      renderChildren(node, ctx, builder);
      builder.breakLines(2);
      return;
    case 'div':
      builder.breakLines(1);
      renderChildren(node, ctx, builder);
      builder.breakLines(1);
      return;
    case 'table':
      builder.breakLines(2);
      renderChildren(node, ctx, builder);
      builder.breakLines(2);
      return;
    case 'blockquote': {
      const inner = new TextBuilder();
      renderChildren(node, ctx, inner);
      const content = inner.finish();
      builder.breakLines(2);
      for (const line of content.split('\n')) {
        builder.appendRaw(line ? `> ${line}` : '>');
        builder.appendRaw('\n');
      }
      builder.breakLines(2);
      return;
    }
    case 'pre':
      builder.breakLines(2);
      builder.appendRaw(rawText(node));
      builder.breakLines(2);
      return;
    case 'ul':
      renderList(node, ctx, builder, false);
      return;
    case 'ol':
      renderList(node, ctx, builder, true);
      return;
    default:
      renderChildren(node, ctx, builder);
  }
}

export function htmlToText(html: string): string {
  const document = parseDocument(html, { decodeEntities: true }) as unknown as HtmlNode;
  const builder = new TextBuilder();
  for (const child of document.children ?? []) {
    renderNode(child, { listDepth: 0, uppercase: false }, builder);
  }
  return builder.finish();
}
