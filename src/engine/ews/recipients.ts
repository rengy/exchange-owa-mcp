import type { RecipientMatch, ResolveRecipientsResult } from '../mail-engine.js';
import { withEwsTimeout } from './connection.js';
import { safeGet } from './mappers.js';
import type { EwsModule, EwsService } from './types.js';

export async function resolveRecipients(
  ews: EwsModule,
  service: EwsService,
  names: string[],
  timeoutMs: number,
): Promise<ResolveRecipientsResult> {
  const results: ResolveRecipientsResult['results'] = [];
  for (const input of names) {
    try {
      const collection = await withEwsTimeout(
        service.ResolveName(input, ews.ResolveNameSearchLocation.DirectoryOnly ?? 0, false),
        timeoutMs,
        '解析收件人超时',
      );
      const matches: RecipientMatch[] = [];
      for (let index = 0; index < collection.Count; index += 1) {
        const resolution = safeGet(() => collection._getItem(index), null);
        const mailbox = resolution?.Mailbox;
        if (!mailbox?.Address) continue;
        matches.push({
          name: mailbox.Name ?? '',
          email: mailbox.Address,
          routingType: safeGet(() => (mailbox as { RoutingType?: string }).RoutingType ?? 'SMTP', 'SMTP'),
        });
      }
      results.push({ input, matches });
    } catch {
      results.push({ input, matches: [] });
    }
  }
  return { results };
}
