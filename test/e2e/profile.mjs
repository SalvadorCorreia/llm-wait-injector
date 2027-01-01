import os from "node:os";
import path from "node:path";

/** Default browser profile shared by `npm run e2e` and `npm run e2e:login`. */
export const DEFAULT_PROFILE = path.join(
  os.homedir(),
  ".cache",
  "llm-wait-injector",
  "e2e-profile",
);
