import { getSession } from "@/lib/auth/session";
import { loadContactChannels, supportUnreadCount } from "../queries";
import { type LauncherMode, SupportLauncher } from "./support-launcher";

/** Server wrapper: decides what the floating support button offers for the current visitor. */
export async function SupportLauncherSlot({ next = "/portal/support" }: { next?: string }) {
  const [session, channels] = await Promise.all([getSession(), loadContactChannels()]);
  let mode: LauncherMode;
  if (session?.can("portal.access")) {
    mode = { kind: "customer", userId: session.userId, unread: await supportUnreadCount() };
  } else if (session?.isStaff) {
    mode = { kind: "staff" };
  } else {
    mode = { kind: "guest", loginHref: `/login?next=${encodeURIComponent(next)}` };
  }
  return <SupportLauncher channels={channels} mode={mode} />;
}
