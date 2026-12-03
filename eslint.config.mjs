import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Never ship the service-role client or server secrets to the browser.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/supabase/admin",
              message: "Service-role client: server-only, use after explicit authorization.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/app/**/route.ts", "scripts/**", "src/lib/supabase/admin.ts", "src/lib/integrations/storage/admin-ops.ts", "src/lib/integrations/payments/sandbox.ts", "src/lib/integrations/research/verified-save.ts", "src/lib/ai/server-ops.ts"],
    rules: { "no-restricted-imports": "off" },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/types/database.ts",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
