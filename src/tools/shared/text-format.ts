import type {
  DownloadAttachmentResult,
  EmailAddressDto,
  EmailDetail,
  EmailSummary,
  FolderDto,
  ResolveRecipientsResult,
} from '../../engine/mail-engine.js';

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function address(value: EmailAddressDto): string {
  const name = oneLine(value.name);
  return name ? `${name} <${value.email}>` : value.email;
}

function addresses(values: EmailAddressDto[]): string {
  return values.length > 0 ? values.map(address).join(', ') : '（无）';
}

export function formatEmailList(
  emails: EmailSummary[],
  folders: string[],
  page: number,
  hasMore: boolean,
  total?: number,
): string {
  const scope = folders.join('、');
  if (emails.length === 0) {
    return `没有找到符合条件的邮件（${scope}）。`;
  }
  const totalNote = total !== undefined ? `，共 ${total} 封` : '';
  const header =
    `找到 ${emails.length} 封邮件（${scope}），第 ${page} 页${totalNote}，` +
    `${hasMore ? '还有更多' : '已到末页'}。`;
  const lines = emails.map((email, index) => {
    const flags: string[] = [];
    if (!email.isRead) flags.push('未读');
    if (email.importance === 'high') flags.push('高重要性');
    if (email.importance === 'low') flags.push('低重要性');
    if (email.hasAttachments) flags.push('含附件');
    const flagText = flags.length > 0 ? ` [${flags.join('，')}]` : '';
    const folderText = folders.length > 1 ? `（${email.folder}）` : '';
    const preview = email.preview ? `\n   预览: ${oneLine(email.preview)}` : '';
    return (
      `${index + 1}. [${email.receivedAt}] ${address(email.sender)} — ` +
      `${oneLine(email.subject) || '(无主题)'}${flagText}${folderText}\n` +
      `   message_id: ${email.messageId}${preview}`
    );
  });
  return `${header}\n\n${lines.join('\n')}`;
}

export function formatEmailDetail(email: EmailDetail): string {
  const lines: string[] = [
    `邮件：${oneLine(email.subject) || '(无主题)'}`,
    `message_id: ${email.messageId}`,
    `文件夹: ${email.folder || '（未知）'}`,
    `发件人: ${address(email.sender)}`,
    `收件人: ${addresses(email.to)}`,
    `抄送: ${addresses(email.cc)}`,
    `密送: ${addresses(email.bcc)}`,
    `接收时间: ${email.receivedAt || '（未知）'}`,
    `发送时间: ${email.sentAt || '（未知）'}`,
    `状态: ${email.isRead ? '已读' : '未读'}，重要性: ${email.importance}`,
    `附件: ${email.attachments.length} 个`,
  ];
  for (const attachment of email.attachments) {
    lines.push(
      `  - ${attachment.name}（${attachment.sizeBytes} 字节，${attachment.contentType || '未知类型'}）` +
        `\n    attachment_id: ${attachment.attachmentId}`,
    );
  }
  const bodyLabel = email.body.truncated ? '正文（已截断）' : '正文';
  if (email.body.text !== undefined) {
    lines.push(`${bodyLabel}:`, email.body.text || '（空）');
  } else if (email.body.html !== undefined) {
    lines.push(`${bodyLabel}（HTML）:`, email.body.html || '（空）');
  } else {
    lines.push(`${bodyLabel}: （空）`);
  }
  if (email.internetMessageHeaders && email.internetMessageHeaders.length > 0) {
    lines.push('Internet 头:');
    for (const header of email.internetMessageHeaders) {
      lines.push(`  ${header.name}: ${header.value}`);
    }
  }
  return lines.join('\n');
}

export function formatFolderList(folders: FolderDto[], parent: string, includeCounts: boolean): string {
  if (folders.length === 0) {
    return `文件夹 ${parent} 下没有子文件夹。`;
  }
  const lines = folders.map((folder, index) => {
    const alias = folder.wellKnown ? ` [${folder.wellKnown}]` : '';
    const counts = includeCounts ? ` 未读 ${folder.unreadCount} / 共 ${folder.totalCount}` : '';
    return `${index + 1}. ${folder.path}${alias}${counts} / 子文件夹 ${folder.childCount}`;
  });
  return `文件夹 ${parent}（${folders.length} 个）:\n${lines.join('\n')}`;
}

export function formatRecipients(result: ResolveRecipientsResult): string {
  const matched = result.results.filter((item) => item.matches.length > 0).length;
  const lines: string[] = [`解析 ${result.results.length} 个名称，${matched} 个有匹配：`];
  for (const item of result.results) {
    lines.push(`- ${item.input}:`);
    if (item.matches.length === 0) {
      lines.push('  （无匹配）');
      continue;
    }
    for (const match of item.matches) {
      lines.push(`  - ${match.name || '(无姓名)'} <${match.email}>（${match.routingType || 'SMTP'}）`);
    }
  }
  return lines.join('\n');
}

export function formatDownloadAttachment(result: DownloadAttachmentResult): string {
  if (result.savedPath) {
    return (
      `附件已保存：${result.savedPath}\n` +
      `名称: ${result.name}\n` +
      `大小: ${result.sizeBytes} 字节\n` +
      `类型: ${result.contentType || '未知'}\n` +
      `SHA256: ${result.sha256}`
    );
  }
  return (
    `附件已读取：${result.name}（${result.sizeBytes} 字节，${result.contentType || '未知类型'}）\n` +
    `SHA256: ${result.sha256}\n` +
    'base64 内容在 structuredContent.content_base64 中。'
  );
}
