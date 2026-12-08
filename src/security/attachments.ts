import { readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, isAbsolute, relative, resolve } from 'node:path';
import { lookup } from 'mime-types';
import type { AppConfig } from '../config/schema.js';
import { expandHome } from '../config/secrets.js';
import { ExchangeError } from '../engine/errors.js';
import type { ComposeAttachment } from '../engine/mail-engine.js';

export interface ResolvedAttachment {
  filename: string;
  contentBase64: string;
  contentType: string;
  sizeBytes: number;
}

const BASE64_PATTERN = /^[A-Za-z0-9+/]*={0,2}$/;

function mimeType(filename: string, explicit?: string): string {
  return explicit ?? (lookup(filename) || 'application/octet-stream');
}

function isInside(file: string, dir: string): boolean {
  const rel = relative(dir, file);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function safeName(value: string): string {
  const cleaned = [...basename(value)]
    .filter((char) => char.charCodeAt(0) > 31)
    .join('')
    .trim();
  return cleaned || 'attachment';
}

export function resolveAttachments(inputs: ComposeAttachment[], config: AppConfig): ResolvedAttachment[] {
  const maxBytes = Math.floor(config.attachments.maxMb * 1024 * 1024);
  const allowedDirs = config.attachments.allowedUploadDirs.map((dir) => {
    const expanded = expandHome(dir);
    try {
      return realpathSync(expanded);
    } catch {
      return resolve(expanded);
    }
  });

  return inputs.map((input) => {
    if (input.path) {
      if (allowedDirs.length === 0) {
        throw new ExchangeError(
          'ATTACHMENT_PATH_DENIED',
          '当前模式禁止通过本地路径添加附件',
          '配置 EWS_MCP_ALLOWED_UPLOAD_DIRS，或改用 content_base64',
        );
      }
      let realPath: string;
      try {
        realPath = realpathSync(expandHome(input.path));
      } catch {
        throw new ExchangeError('INVALID_ARGUMENT', `附件不存在或不可读：${input.path}`, '检查路径与权限');
      }
      if (!allowedDirs.some((dir) => isInside(realPath, dir))) {
        throw new ExchangeError(
          'ATTACHMENT_PATH_DENIED',
          `附件路径不在允许目录内：${input.path}`,
          '把文件放到 EWS_MCP_ALLOWED_UPLOAD_DIRS 指定目录，或改用 content_base64',
        );
      }
      const stat = statSync(realPath);
      if (!stat.isFile()) {
        throw new ExchangeError('INVALID_ARGUMENT', `附件不是普通文件：${input.path}`);
      }
      if (stat.size > maxBytes) {
        throw new ExchangeError(
          'ATTACHMENT_TOO_LARGE',
          `附件超过上限 ${config.attachments.maxMb}MB：${input.path}`,
          '调大 EWS_MCP_MAX_ATTACHMENT_MB，或改用链接',
        );
      }
      const filename = safeName(input.filename ?? realPath);
      return {
        filename,
        contentBase64: readFileSync(realPath).toString('base64'),
        contentType: mimeType(filename, input.contentType),
        sizeBytes: stat.size,
      };
    }

    if (input.contentBase64) {
      const content = input.contentBase64.trim();
      if (content.length % 4 !== 0 || !BASE64_PATTERN.test(content)) {
        throw new ExchangeError('INVALID_ARGUMENT', 'content_base64 不是合法的 base64');
      }
      const sizeBytes = Buffer.from(content, 'base64').length;
      if (sizeBytes > maxBytes) {
        throw new ExchangeError(
          'ATTACHMENT_TOO_LARGE',
          `附件超过上限 ${config.attachments.maxMb}MB`,
          '调大 EWS_MCP_MAX_ATTACHMENT_MB',
        );
      }
      const filename = safeName(input.filename ?? 'attachment');
      return {
        filename,
        contentBase64: content,
        contentType: mimeType(filename, input.contentType),
        sizeBytes,
      };
    }

    throw new ExchangeError('INVALID_ARGUMENT', '附件必须提供 path 或 content_base64', '两者二选一');
  });
}
