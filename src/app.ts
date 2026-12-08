import type { AppConfig } from './config/schema.js';
import { EwsEngine } from './engine/ews/ews-engine.js';
import type { MailEngine } from './engine/mail-engine.js';
import type { Logger } from './infra/logger.js';
import { MailService } from './services/mail-service.js';

export interface AppContext {
  readonly config: AppConfig;
  readonly logger: Logger;
  readonly mail: MailService;
  readonly startedAt: number;
}

export function createAppContext(
  config: AppConfig,
  logger: Logger,
  engine: MailEngine = new EwsEngine(config),
): AppContext {
  return {
    config,
    logger,
    mail: new MailService(config, engine),
    startedAt: Date.now(),
  };
}
