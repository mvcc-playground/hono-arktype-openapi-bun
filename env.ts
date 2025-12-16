import { createEnv } from "arkenv";

export const env = createEnv({
  PORT: "number.port",
  SQLITE_URL: "string = 'sqlite.db'",
}) 