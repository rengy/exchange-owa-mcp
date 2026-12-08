import { describe, expect, it } from 'vitest';
import type {
  DownloadAttachmentResult,
  EmailDetail,
  EmailSummary,
  FolderDto,
} from '../../src/engine/mail-engine.js';
import {
  formatDownloadAttachment,
  formatEmailDetail,
  formatEmailList,
  formatFolderList,
  formatRecipients,
} from '../../src/tools/shared/text-format.js';

const summary: EmailSummary = {
  messageId: 'AAMk-message-1',
  subject: 'Q4 预算复核',
  sender: { name: '张三', email: 'zhangsan@example.com' },
  receivedAt: '2026-12-08T09:12:00+08:00',
  sentAt: '2026-12-08T09:11:40+08:00',
  sizeBytes: 48213,
  isRead: false,
  hasAttachments: true,
  importance: 'high',
  folder: 'inbox',
};

const detail: EmailDetail = {
  ...summary,
  to: [{ name: '李四', email: 'lisi@example.com' }],
  cc: [],
  bcc: [],
  conversationId: 'conv-1',
  body: { text: '各位好，请复核预算。', truncated: false, chars: 12 },
  attachments: [
    {
      attachmentId: 'att-1',
      name: '预算.xlsx',
      sizeBytes: 23811,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
  ],
};

describe('text formatting', () => {
  it('lists every email with its message_id in plain text', () => {
    const text = formatEmailList([summary], ['inbox'], 1, false, 1);
    expect(text).toContain('找到 1 封邮件');
    expect(text).toContain('AAMk-message-1');
    expect(text).toContain('zhangsan@example.com');
    expect(text).toContain('Q4 预算复核');
    expect(text).toContain('2026-12-08T09:12:00+08:00');
    expect(text).toContain('含附件');
    expect(text).toContain('未读');
  });

  it('includes body, recipients and attachment ids in detail text', () => {
    const text = formatEmailDetail(detail);
    expect(text).toContain('各位好，请复核预算。');
    expect(text).toContain('lisi@example.com');
    expect(text).toContain('att-1');
    expect(text).toContain('预算.xlsx');
    expect(text).toContain('AAMk-message-1');
  });

  it('formats folders, recipients and downloads', () => {
    const folders: FolderDto[] = [
      {
        path: '/收件箱',
        name: '收件箱',
        wellKnown: 'inbox',
        unreadCount: 12,
        totalCount: 3401,
        childCount: 0,
      },
    ];
    expect(formatFolderList(folders, '/', true)).toContain('/收件箱 [inbox]');
    expect(formatFolderList(folders, '/', true)).toContain('未读 12');
    expect(
      formatRecipients({
        results: [
          { input: '张三', matches: [{ name: '张三', email: 'zhangsan@example.com', routingType: 'SMTP' }] },
        ],
      }),
    ).toContain('zhangsan@example.com');

    const saved: DownloadAttachmentResult = {
      savedPath: '/tmp/a.txt',
      name: 'a.txt',
      sizeBytes: 3,
      contentType: 'text/plain',
      sha256: 'abc',
    };
    expect(formatDownloadAttachment(saved)).toContain('/tmp/a.txt');
    expect(formatDownloadAttachment({ ...saved, savedPath: undefined, contentBase64: 'aGk=' })).toContain(
      'structuredContent.content_base64',
    );
  });
});
