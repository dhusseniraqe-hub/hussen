import type { Dictionary } from "./ar";
import ar from "./ar";

/**
 * Kurdish (Sorani, RTL) — structure ready, translation pending.
 * Falls back to Arabic until translated. To enable:
 *   1. Translate the keys below (same shape as ar.ts).
 *   2. Add "ku" to ENABLED_LOCALES in src/lib/i18n/config.ts.
 */
const ku: Dictionary = {
  ...ar,
};

export default ku;
