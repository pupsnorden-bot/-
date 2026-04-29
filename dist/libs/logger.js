import { pino, stdSerializers } from 'pino';
const logger = pino({
    level: process.env.LOG_LEVEL ?? 'info',
    errorKey: 'err',
    serializers: {
        err: stdSerializers.err,
        error: stdSerializers.err,
    },
    ...(process.env.NODE_ENV !== 'production'
        ? {
            transport: {
                target: 'pino-pretty',
                options: {
                    colorize: true,
                    translateTime: 'SYS:standard',
                    ignore: 'pid,hostname',
                },
            },
        }
        : {}),
});
export { logger };
//# sourceMappingURL=logger.js.map