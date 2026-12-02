"use client";

import { useRouter } from "next/navigation";
import { CustomerPicker, type PickedCustomer } from "@/features/customers/components/customer-picker";
import { useI18n } from "@/lib/i18n/client";

export function StatementPicker({ current }: { current: PickedCustomer | null }) {
  const { t } = useI18n();
  const router = useRouter();
  return (
    <div className="max-w-md">
      <CustomerPicker
        label={t.reports.selectCustomer}
        value={current}
        onChange={(c) =>
          router.push(c ? `/admin/reports?tab=statement&customer=${c.id}` : "/admin/reports?tab=statement")
        }
      />
    </div>
  );
}
