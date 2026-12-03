import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" aria-hidden className={cn("size-8 shrink-0", className)}>
      <rect width="512" height="512" rx="112" fill="#0F172A" />
      <path d="M256 168c-34-26-82-38-136-36v220c54-2 102 10 136 36z" fill="#D4AF37" />
      <path d="M256 168c34-26 82-38 136-36v220c-54-2-102 10-136 36z" fill="#F1F5F9" />
      <circle cx="318" cy="250" r="44" fill="none" stroke="#0D9488" strokeWidth="20" />
      <path d="M349 282l34 34" stroke="#0D9488" strokeWidth="22" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-bold", className)}>
      <LogoMark />
      <span className="text-lg tracking-tight">{name}</span>
    </span>
  );
}
