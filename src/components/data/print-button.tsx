"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PrintButton({ label, hint }: { label: string; hint?: string }) {
  return (
    <Button variant="outline" onClick={() => window.print()} title={hint} className="print:hidden">
      <Printer /> {label}
    </Button>
  );
}
