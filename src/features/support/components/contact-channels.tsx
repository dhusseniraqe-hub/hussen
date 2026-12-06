"use client";

import { Mail, MessageCircle, MessagesSquare, Phone, Send } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { type ContactChannels as Channels, mailtoLink, telegramLink, telLink, whatsappLink } from "@/lib/contact";
import { useI18n } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Contact buttons: in-app chat first, then the office's WhatsApp / Telegram / email / phone. */
export function ContactButtons({
  channels,
  chatHref,
  onChat,
  className,
}: {
  channels: Channels;
  /** Link for the in-app chat (e.g. /portal/support or the login page). */
  chatHref?: string | null;
  /** Or open the chat in place (floating panel). */
  onChat?: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  const s = t.support;
  const links = [
    { key: "whatsapp", href: whatsappLink(channels.whatsapp), icon: MessageCircle, label: s.whatsapp, external: true },
    { key: "telegram", href: telegramLink(channels.telegram), icon: Send, label: s.telegram, external: true },
    { key: "email", href: mailtoLink(channels.email), icon: Mail, label: s.email, external: false },
    { key: "phone", href: telLink(channels.phone), icon: Phone, label: s.phone, external: false },
  ].filter((l): l is typeof l & { href: string } => Boolean(l.href));

  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      {onChat ? (
        <Button type="button" onClick={onChat}>
          <MessagesSquare /> {s.chatNow}
        </Button>
      ) : chatHref ? (
        <Button asChild>
          <Link href={chatHref}>
            <MessagesSquare /> {s.chatNow}
          </Link>
        </Button>
      ) : null}
      {links.map((l) => (
        <Button key={l.key} asChild variant="outline">
          <a
            href={l.href}
            {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
            data-channel={l.key}
          >
            <l.icon className={l.key === "telegram" ? "rtl:-scale-x-100" : undefined} aria-hidden /> {l.label}
          </a>
        </Button>
      ))}
    </div>
  );
}

/** "Contact us" card for the services pages and help centre. */
export function ContactCard({ channels, chatHref }: { channels: Channels; chatHref: string | null }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="contact-title" className="rounded-xl border bg-card p-5 shadow-xs">
      <h2 id="contact-title" className="text-lg font-semibold">
        {t.support.contactTitle}
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">{t.support.contactSubtitle}</p>
      <ContactButtons channels={channels} chatHref={chatHref} className="mt-4" />
    </section>
  );
}
