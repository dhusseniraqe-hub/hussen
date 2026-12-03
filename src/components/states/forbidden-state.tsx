import { ShieldAlert } from "lucide-react";
import { getI18n } from "@/lib/i18n/server";
import { EmptyState } from "./empty-state";

export async function ForbiddenState() {
  const { t } = await getI18n();
  return <EmptyState icon={ShieldAlert} title={t.common.forbiddenTitle} description={t.common.forbiddenBody} />;
}
