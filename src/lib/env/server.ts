import "server-only";

import { parseEnv, serverEnvSchema, type ServerEnv } from "./schema";

/** Validated server environment. Throws at first import if anything is missing or malformed. */
export const serverEnv: ServerEnv = parseEnv(serverEnvSchema, process.env, "server");
