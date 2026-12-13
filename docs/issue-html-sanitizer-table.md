# Issue: MCP 邮件 HTML 清洗剥离表格结构属性（colspan / colgroup）

- 仓库：`media/bdc/mbd/ai-agent/exchange-owa-mcp`
- 影响版本：当前 HEAD（`72cb852`）
- 涉及工具：`send_email`、`update_draft`（`body_type: "html"`）
- 严重程度：阻断团队周报、安全双周报等表格版邮件
- 发现场景：2026 年第 50 周媒体大数据产品研发周报草稿

## 1. 现象

调用 `send_email(delivery="draft", body_type="html", body=<表格 HTML>)` 后，写入草稿箱的正文被改写：

- `<td colspan="4">` 变成 `<td>`，跨列信息丢失；
- `<colgroup><col width="30">…</colgroup>` 整段消失，列宽声明丢失；
- 表头是 4 个 `<td>`，标题行只剩 1 个 `<td>`，整表列结构错位，OWA 中渲染完全变形。

## 2. 最小复现

```ts
await send_email({
  delivery: 'draft',
  body_type: 'html',
  to: ['someone@founder.com.cn'],
  subject: 'table test',
  body:
    '<table border="1"><tr><td colspan="4" style="width:600px;background:#2e75b6;">TITLE</td></tr>' +
    '<tr><td>A</td><td>B</td><td>C</td><td>D</td></tr></table>',
});
```

读回草稿正文（`get_email` 或 EWS `Item.body`）得到：

```html
<table><tbody>
<tr><td style="width:600px;background:#2e75b6;text-align:center">TITLE-TEST</td></tr>
<tr><td>A</td><td>B</td><td>C</td><td>D</td></tr>
</tbody></table>
```

`colspan` 与 `colgroup` 均已丢失。

## 3. 根因

`src/security/html.ts`（全文约 50 行）：

```ts
const ALLOWED_TAGS = [
  'a','b','blockquote','br','code','div','em','h1'..'h6','hr','i','img',
  'li','ol','p','pre','span','strong','table','tbody','td','th','thead','tr','u','ul',
];

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ['href', 'title', 'target'],
    img: ['src', 'alt', 'width', 'height'],
    '*': ['style'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'cid'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
};

export function sanitizeEmailHtml(html: string): string {
  return sanitizeHtml(html, OPTIONS);
}
```

1. `ALLOWED_TAGS` 缺少 `colgroup`、`col`，列宽声明被 `disallowedTagsMode: 'discard'` 丢弃；
2. `allowedAttributes` 只允许 `style`，缺少 `colspan`、`rowspan`，跨列/跨行属性被剥离。

调用点：`src/services/mail-service.ts` 第 105 行与第 180 行，`compose` 与 `update` 都会经过 `sanitizeEmailHtml`。

## 4. 对照验证

同一份 HTML 不经过本服务、直接用 EWS（exchangelib）写入同一封草稿，读回结果：

| 指标 | 源 HTML | EWS 直连写入 |
| --- | --- | --- |
| `<tr>` | 8 | 8 |
| `<td>` | 29 | 29 |
| `colspan` | 1 | 1 |
| `colgroup` | 2 | 2 |
| `<p>` | 58 | 58 |
| 纯文本长度 | 1174 | 1174 |

说明丢结构发生在 sanitize 环节，不是 Exchange 落库时的规范化。

## 5. 期望行为

`sanitizeEmailHtml` 只移除脚本、事件属性等危险内容，保留邮件排版所需的表格结构属性；含 `colspan`/`colgroup` 的表格清洗后结构与关键属性不变。

## 6. 修复建议

```ts
const ALLOWED_TAGS = [
  // ...原有标签
  'table', 'tbody', 'td', 'th', 'thead', 'tr',
  'colgroup', 'col', // 新增
];

const OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ['href', 'title', 'target'],
    img: ['src', 'alt', 'width', 'height'],
    td: ['colspan', 'rowspan', 'width', 'height', 'align', 'valign'],
    th: ['colspan', 'rowspan', 'width', 'height', 'align', 'valign'],
    table: ['border', 'cellpadding', 'cellspacing', 'width', 'align'],
    col: ['width', 'span', 'align'],
    colgroup: ['width', 'span', 'align'],
    '*': ['style'],
  },
  allowedSchemes: ['http', 'https', 'mailto', 'cid'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
};
```

回归用例（放在 `test/unit/`，可加到 `test/unit/mail-service.test.ts` 的 compose 用例旁）：

```ts
it('keeps table structure attributes', () => {
  const input =
    '<table><colgroup><col width="30"></colgroup><tbody>' +
    '<tr><td colspan="4">T</td></tr><tr><td>A</td></tr></tbody></table>';
  const out = sanitizeEmailHtml(input);
  expect(out).toContain('colgroup');
  expect(out).toContain('colspan="4"');
});
```

## 7. 验收方式

1. `npm run check`（lint + typecheck + vitest）通过；
2. 用第 2 节最小复现创建草稿，读回正文后 `colspan`、`colgroup`、`tr`/`td`/`p` 计数与源 HTML 完全一致；
3. 构造含 `<script>`、`onclick` 的输入，确认仍被清除（回归安全能力）。

## 8. 影响面

- 团队周报、安全双周报等所有使用表格模板的邮件，经本服务创建草稿后版式失真；
- 与历史上 exchangelib 直接发送的邮件格式不一致；
- 当前规避手段：绕过本服务、用 EWS 直连改写草稿正文（`update_fields=['body']`）。
