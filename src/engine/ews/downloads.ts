import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import type { AppConfig } from '../../config/schema.js';
import { expandHome } from '../../config/secrets.js';
import { ExchangeError } from '../errors.js';
import type { DownloadAttachmentRequest, DownloadAttachmentResult } from '../mail-engine.js';
import { withEwsTimeout } from './connection.js';
import { mapEwsError } from './errors.js';
import { safeGet } from './mappers.js';
import type { EwsAttachment, EwsMessage, EwsModule, EwsService } from './types.js';

const MAX_BASE64_BYTES = 5 * 1024 * 1024;

export async function downloadAttachment(
  ews: EwsModule,
  service: EwsService,
  request: DownloadAttachmentRequest,
  config: AppConfig,
  timeoutMs: number,
): Promise<DownloadAttachmentResult> {
  let message: EwsMessage;
  try {
    message = await withEwsTimeout(
      ews.EmailMessage.Bind(
        service,
        new ews.ItemId(request.messageId),
        new ews.PropertySet(ews.BasePropertySet.IdOnly, [ews.ItemSchema.Attachments]),
      ),
      timeoutMs,
      '读取附件列表超时',
    );
  } catch (error) {
    throw mapEwsError(error);
  }

  let attachments: EwsMessage['Attachments'] | null = null;
  try {
    attachments = message.Attachments;
  } catch {
    attachments = null;
  }
  const count = attachments?.Count ?? 0;
  let match: EwsAttachment | undefined;
  for (let index = 0; index < count; index += 1) {
    const attachment = safeItem(attachments as EwsMessage['Attachments'], index);
    if (!attachment) continue;
    const id = attachmentId(attachment);
    if (request.attachmentId) {
      if (id === request.attachmentId) {
        match = attachment;
        break;
      }
      continue;
    }
    if (request.attachmentName && attachment.Name === request.attachmentName) {
      match = attachment;
      break;
    }
  }
  if (!match) {
    throw new ExchangeError(
      'NOT_FOUND',
      request.attachmentId
        ? `未找到附件：${request.attachmentId}`
        : `未找到附件：${request.attachmentName ?? ''}`,
      '先用 get_email 获取 attachment_id / attachment_name',
    );
  }

  if (!match.Load) {
    throw new ExchangeError('UPSTREAM_ERROR', '附件不支持内容下载');
  }
  try {
    await withEwsTimeout(match.Load(), timeoutMs, '下载附件超时');
  } catch (error) {
    throw mapEwsError(error);
  }
  const base64 = match.Base64Content ?? '';
  if (!base64) {
    throw new ExchangeError('UPSTREAM_ERROR', '附件内容为空');
  }
  const buffer = Buffer.from(base64, 'base64');
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const name = safeName(match.Name ?? 'attachment');
  const contentType = match.ContentType ?? '';

  if (request.returnBase64) {
    if (buffer.length > MAX_BASE64_BYTES) {
      throw new ExchangeError(
        'ATTACHMENT_TOO_LARGE',
        `附件超过 5MB，不能直接返回 base64（${buffer.length} 字节）`,
        '改用 save_path 落盘，再通过文件读取',
      );
    }
    return { name, sizeBytes: buffer.length, contentType, sha256, contentBase64: base64 };
  }

  const downloadDir = resolve(expandHome(config.attachments.downloadDir));
  const target = resolveTarget(downloadDir, request.savePath, name, config);
  if (existsSync(target) && !request.overwrite) {
    throw new ExchangeError(
      'INVALID_ARGUMENT',
      `目标文件已存在：${target}`,
      '传 overwrite=true 覆盖，或换一个 save_path',
    );
  }
  try {
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, buffer);
  } catch (error) {
    throw new ExchangeError(
      'UPSTREAM_ERROR',
      `写入附件失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return { savedPath: target, name, sizeBytes: buffer.length, contentType, sha256 };
}

function resolveTarget(
  downloadDir: string,
  savePath: string | undefined,
  filename: string,
  config: AppConfig,
): string {
  const allowed = [
    downloadDir,
    ...config.attachments.allowedUploadDirs.map((dir) => resolve(expandHome(dir))),
  ];
  if (!savePath) return join(downloadDir, filename);
  const candidate = isAbsolute(savePath) ? resolve(savePath) : resolve(join(downloadDir, savePath));
  const finalPath =
    existsSync(candidate) && statSync(candidate).isDirectory() ? join(candidate, filename) : candidate;
  if (!allowed.some((dir) => isInside(finalPath, dir))) {
    throw new ExchangeError(
      'ATTACHMENT_PATH_DENIED',
      `保存路径不在允许目录内：${finalPath}`,
      `允许目录：${allowed.join(', ')}`,
    );
  }
  return finalPath;
}

function isInside(file: string, dir: string): boolean {
  const rel = relative(dir, file);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function safeName(value: string): string {
  const base = value.split(/[\\/]/).pop() ?? 'attachment';
  return base.replace(/[\r\n\t]/g, '').trim() || 'attachment';
}

function attachmentId(attachment: EwsAttachment): string {
  return safeGet(() => {
    if (attachment.Id?.UniqueId) return attachment.Id.UniqueId;
    if (attachment.Id && typeof attachment.Id.ToString === 'function') return attachment.Id.ToString();
    return attachment.Id ? String(attachment.Id) : '';
  }, '');
}

function safeItem(
  collection: { _getItem(index: number): EwsAttachment },
  index: number,
): EwsAttachment | undefined {
  try {
    return collection._getItem(index);
  } catch {
    return undefined;
  }
}
