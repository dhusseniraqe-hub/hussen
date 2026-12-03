"use client";

import { ThemeProvider } from "next-themes";
import { Direction } from "radix-ui";
import type { ReactNode } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Locale } from "@/lib/i18n/config";
import { LOCALE_META } from "@/lib/i18n/config";
import { I18nProvider } from "@/lib/i18n/client";
import { ServiceWorkerRegistration } from "./pwa/service-worker-registration";

export function Providers({ locale, nonce, children }: { locale: Locale; nonce?: string; children: ReactNode }) {
  const dir = LOCALE_META[locale].dir;
  return (
    <ThemeProvider nonce={nonce} attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <I18nProvider locale={locale}>
        <Direction.Provider dir={dir}>
          <TooltipProvider>
            {children}
            <Toaster dir={dir} position={dir === "rtl" ? "bottom-left" : "bottom-right"} richColors closeButton />
            <ServiceWorkerRegistration />
          </TooltipProvider>
        </Direction.Provider>
      </I18nProvider>
    </ThemeProvider>
  );
}
