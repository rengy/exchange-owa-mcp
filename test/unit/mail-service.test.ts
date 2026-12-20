import { describe, expect, it } from 'vitest';
import { type AppConfig, appConfigSchema } from '../../src/config/schema.js';
import { ExchangeError } from '../../src/engine/errors.js';
import type {
  ComposeRequest,
  ComposeResult,
  EmailDetail,
  FindEmailsQuery,
  FindEmailsResult,
  GetEmailOptions,
  MailEngine,
} from '../../src/engine/mail-engine.js';
import { MailService } from '../../src/services/mail-service.js';

class FakeEngine implements MailEngine {
  composeRequests: ComposeRequest[] = [];

  async findEmails(_query: FindEmailsQuery): Promise<FindEmailsResult> {
    return { emails: [], hasMore: false, folders: ['inbox'] };
  }

  async getEmail(_id: string, _options: GetEmailOptions): Promise<EmailDetail> {
    throw new Error('not used');
  }

  async compose(request: ComposeRequest): Promise<ComposeResult> {
    this.composeRequests.push(request);
    return {
      delivery: request.delivery,
      subject: request.subject ?? '',
      to: request.to ?? [],
      cc: request.cc ?? [],
      bcc: request.bcc ?? [],
      attachments: [],
      ...(request.delivery === 'draft' ? { draftId: 'draft-1' } : { messageId: 'sent-1' }),
    };
  }
}

function makeConfig(overrides: Partial<AppConfig['send']> = {}): AppConfig {
  const config = appConfigSchema.parse({
    ews: {
      serverUrl: 'https://owa.example.com/EWS/Exchange.asmx',
      username: 'CORP\\user',
      email: 'user@example.com',
      password: 'secret',
    },
  });
  config.send = { ...config.send, ...overrides };
  return config;
}

function service(config = makeConfig()): { mail: MailService; engine: FakeEngine } {
  const engine = new FakeEngine();
  return { mail: new MailService(config, engine), engine };
}

function expectCode(fn: () => Promise<unknown>, code: string): Promise<void> {
  return fn().then(
    () => {
      throw new Error(`expected ${code}`);
    },
    (error: unknown) => {
      expect(error).toBeInstanceOf(ExchangeError);
      expect((error as ExchangeError).code).toBe(code);
    },
  );
}

describe('MailService.compose', () => {
  it('forwards valid HTML and draft delivery', async () => {
    const { mail, engine } = service();
    const result = await mail.compose({
      kind: 'new',
      delivery: 'draft',
      to: ['user@example.com'],
      subject: 'hello',
      body: '<p style="color:red">hi</p>',
      bodyType: 'html',
    });
    expect(result.delivery).toBe('draft');
    expect(engine.composeRequests[0]?.body).toBe('<p style="color:red">hi</p>');
  });

  it('rejects HTML that contains content which would be filtered', async () => {
    const { mail, engine } = service();
    await expectCode(
      () =>
        mail.compose({
          kind: 'new',
          delivery: 'draft',
          to: ['user@example.com'],
          subject: 'hello',
          body: '<p onclick="steal()">hi</p><script>alert(1)</script>',
          bodyType: 'html',
        }),
      'INVALID_ARGUMENT',
    );
    expect(engine.composeRequests).toHaveLength(0);
  });

  it('rejects invalid HTML when updating a draft', async () => {
    const { mail } = service();
    await expectCode(
      () =>
        mail.updateDraft({
          draftId: 'draft-1',
          replaceRecipients: false,
          body: '<p class="x">hi</p>',
          bodyType: 'html',
        }),
      'INVALID_ARGUMENT',
    );
  });

  it('rejects malformed recipients', async () => {
    const { mail } = service();
    await expectCode(
      () =>
        mail.compose({
          kind: 'new',
          delivery: 'send',
          to: ['not-an-email'],
          subject: 'x',
          body: 'y',
          bodyType: 'text',
        }),
      'INVALID_ARGUMENT',
    );
  });

  it('enforces the recipient domain allowlist', async () => {
    const { mail } = service(makeConfig({ allowedRecipientDomains: ['example.com'] }));
    await expectCode(
      () =>
        mail.compose({
          kind: 'new',
          delivery: 'draft',
          to: ['someone@other.com'],
          subject: 'x',
          body: 'y',
          bodyType: 'text',
        }),
      'RECIPIENT_DOMAIN_DENIED',
    );
  });

  it('requires message_id for replies', async () => {
    const { mail } = service();
    await expectCode(
      () => mail.compose({ kind: 'reply', delivery: 'draft', body: 'x', bodyType: 'text' }),
      'INVALID_ARGUMENT',
    );
  });
});
