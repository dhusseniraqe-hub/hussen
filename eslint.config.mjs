import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Never ship the service-role client or server secrets to the browser.
      // Locale-less formatting renders differently on the server and in the browser (hydration errors).
      "no-restricted-syntax": [
        "error",
        {
          selector: "CallExpression[callee.property.name=/^toLocale(String|DateString|TimeString)$/][arguments.length=0]",
          message: "Use formatNumber/formatDate/formatMoney from @/lib/i18n/format with the current locale.",
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/lib/supabase/admin",
              message: "Service-role client: server-only, use after explicit authorization.",
            },
            {
              name: "@hookform/resolvers/zod",
              message: "Use inputResolver from @/lib/forms/resolver: forms must submit raw input that server actions re-validate.",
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
  {
    files: ["src/lib/forms/resolver.ts"],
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
