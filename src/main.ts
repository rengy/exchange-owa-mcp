import { createAppContext } from './app.js';
import { helpText, parseCli } from './cli.js';
import { loadConfig } from './config/load.js';
import { createLogger } from './infra/logger.js';
import { redactValue } from './infra/redact.js';
import { VERSION } from './infra/version.js';
import { toolManifest } from './tools/registry.js';
import { startHttpServer } from './transports/http.js';
import { startStdioServer } from './transports/stdio.js';

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  const cli = parseCli(argv);

  if (cli.help) {
    process.stdout.write(helpText());
    return 0;
  }
  if (cli.version) {
    process.stdout.write(`${VERSION}\n`);
    return 0;
  }

  const loaded = await loadConfig(cli, { requireCredentials: !cli.printTools });

  if (cli.printTools) {
    process.stdout.write(
      `${JSON.stringify({ version: VERSION, tools: toolManifest(loaded.config) }, null, 2)}\n`,
    );
    return 0;
  }

  if (cli.dryRun) {
    process.stdout.write(
      `${JSON.stringify(
        {
          valid: loaded.problems.length === 0,
          problems: loaded.problems,
          sources: loaded.sources,
          config: redactValue(loaded.config),
        },
        null,
        2,
      )}\n`,
    );
    return loaded.problems.length === 0 ? 0 : 2;
  }

  if (loaded.problems.length > 0) {
    for (const problem of loaded.problems) {
      process.stderr.write(
        `配置错误：${problem.message}${problem.hint ? `\n  提示：${problem.hint}` : ''}\n`,
      );
    }
    return 2;
  }

  const { config } = loaded;
  const logger = createLogger({ level: config.log.level, format: config.log.format });
  const ctx = createAppContext(config, logger);

  if (cli.password) {
    logger.warn('security.password_cli', {
      message: '密码来自 --password，会暴露在进程列表与 Shell 历史中；建议改用 EWS_MCP_PASSWORD',
    });
  }

  logger.info('server.start', {
    version: VERSION,
    transport: config.transport,
    mode: config.tools.mode,
    toolsets: config.tools.toolsets,
    tools: toolManifest(config).length,
    config_file: loaded.sources.configFile,
    node: process.version,
  });

  const running = config.transport === 'http' ? await startHttpServer(ctx) : startStdioServer(ctx);

  const shutdown = (signal: NodeJS.Signals): void => {
    logger.info('server.stop', { signal });
    const timer = setTimeout(() => {
      logger.error('server.stop.timeout');
      process.exit(1);
    }, 10_000);
    timer.unref();
    void running
      .close()
      .then(() => process.exit(0))
      .catch((error: unknown) => {
        logger.error('server.stop.error', {
          error: error instanceof Error ? error.message : String(error),
        });
        process.exit(1);
      });
  };

  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));

  return 0;
}
