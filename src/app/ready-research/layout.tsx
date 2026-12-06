import { PublicHeader } from "@/components/layout/public-header";
import { SupportLauncherSlot } from "@/features/support/components/support-launcher-slot";

export default async function ReadyResearchLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicHeader />
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        {children}
      </main>
      <SupportLauncherSlot />
    </div>
  );
}
