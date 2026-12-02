"use client";

import { ClipboardList, Loader2, Search, Sparkles, BookOpen, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Badge } from "@/components/ui/badge";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { globalSearchAction, type SearchResult } from "@/features/search/actions";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import { phaseForHref, visibleNav } from "@/lib/navigation/admin-nav";

const KIND_ICON = { customer: Users, order: ClipboardList, service: Sparkles, source: BookOpen } as const;

export function CommandPalette({
  permissions,
  open,
  onOpenChange,
}: {
  permissions: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [pending, startTransition] = useTransition();

  // Ctrl/⌘ + K toggles the palette
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onOpenChange]);

  // Debounced server search
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const handle = setTimeout(() => {
      startTransition(async () => {
        const res = await globalSearchAction(q);
        setResults(res.ok ? (res.data ?? []) : []);
      });
    }, 250);
    return () => clearTimeout(handle);
  }, [query]);

  const go = (href: string) => {
    onOpenChange(false);
    setQuery("");
    setResults([]);
    router.push(href);
  };

  const q = query.trim().toLowerCase();
  const navItems = visibleNav(permissions)
    .flatMap((g) => g.items)
    .filter((i) => !q || t.nav[i.key].toLowerCase().includes(q) || i.key.includes(q));
  const showResults = query.trim().length >= 2;

  return (
    <CommandDialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (!o) {
          setQuery("");
          setResults([]);
        }
      }}
      title={t.shell.commandPlaceholder}
      description={t.shell.commandMinChars}
      closeLabel={t.common.close}
      shouldFilter={false}
    >
      <CommandInput placeholder={t.shell.commandPlaceholder} value={query} onValueChange={setQuery} />
      <CommandList>
        {!showResults && navItems.length === 0 && <CommandEmpty>{t.shell.commandEmpty}</CommandEmpty>}
        {navItems.length > 0 && (
          <CommandGroup heading={t.shell.commandNavigation}>
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <CommandItem
                  key={item.key}
                  value={`nav-${item.key}`}
                  disabled={Boolean(item.phase)}
                  onSelect={() => go(item.href)}
                >
                  <Icon aria-hidden />
                  <span className="flex-1">{t.nav[item.key]}</span>
                  {item.phase && <Badge variant="muted">{fmt(t.common.phase, { n: item.phase })}</Badge>}
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}
        {showResults && (
          <>
            <CommandSeparator />
            <CommandGroup heading={t.shell.commandResults}>
              {pending && (
                <div className="flex items-center gap-2 px-2 py-3 text-sm text-muted-foreground" role="status">
                  <Loader2 className="size-4 animate-spin" aria-hidden /> {t.shell.commandSearching}
                </div>
              )}
              {!pending && results.length === 0 && (
                <div className="px-2 py-3 text-sm text-muted-foreground">{t.shell.commandEmpty}</div>
              )}
              {!pending &&
                results.map((r) => {
                  const Icon = KIND_ICON[r.kind as keyof typeof KIND_ICON] ?? Search;
                  const phase = phaseForHref(r.href);
                  const kindLabel = t.shell.resultKinds[r.kind as keyof typeof t.shell.resultKinds] ?? r.kind;
                  return (
                    <CommandItem
                      key={`${r.kind}-${r.id}`}
                      value={`${r.kind}-${r.id}`}
                      disabled={Boolean(phase)}
                      onSelect={() => go(r.href)}
                    >
                      <Icon aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="truncate">{r.title}</p>
                        <p className="truncate text-xs text-muted-foreground ltr-nums">{r.subtitle}</p>
                      </div>
                      <Badge variant="outline">{kindLabel}</Badge>
                      {phase && <Badge variant="muted">{fmt(t.common.phase, { n: phase })}</Badge>}
                    </CommandItem>
                  );
                })}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
