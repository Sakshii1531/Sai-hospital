import { logger } from './logger.js';

const FORCE_EXIT_AFTER_MS = 10_000;

/**
 * Runs cleanup tasks once on SIGTERM/SIGINT (or a fatal error) and exits.
 * Tasks run in order, e.g. stop accepting work first, then close connections.
 */
export function handleShutdown(tasks: Array<() => Promise<unknown>>) {
  let shuttingDown = false;

  const shutdown = async (reason: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ reason }, 'Shutting down');

    setTimeout(() => {
      logger.error('Forced exit after shutdown timeout');
      process.exit(1);
    }, FORCE_EXIT_AFTER_MS).unref();

    for (const task of tasks) {
      try {
        await task();
      } catch (err) {
        logger.error({ err }, 'Shutdown task failed');
      }
    }
    process.exit(exitCode);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => {
    logger.fatal({ err }, 'Unhandled promise rejection');
    void shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    void shutdown('uncaughtException', 1);
  });
}
