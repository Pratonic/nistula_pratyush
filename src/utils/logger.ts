import pino from "pino";
import { env, isProd } from "../config/env";

export const logger = pino({
  level: env.logLevel,
  transport: isProd
    ? undefined
    : {
        target: "pino-pretty",
        options: { colorize: true, translateTime: "SYS:HH:MM:ss" },
      },
  base: { service: "nistula-backend" },
});
