"use client";

import { Pencil, Plus, UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FormError } from "@/components/forms/form-error";
import { useActionForm } from "@/components/forms/use-action-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/format";
import {
  endSubscriptionAction,
  expireSubscriptionsAction,
  findPortalUsersAction,
  grantSubscriptionAction,
  savePlanAction,
  type PlanInput,
} from "../actions";

type Plan = {
  id: string;
  code: string;
  name_ar: string;
  name_en: string;
  description_ar: string | null;
  description_en: string | null;
  price_monthly: number;
  price_yearly: number;
  ai_requests_monthly: number;
  search_requests_daily: number;
  storage_mb: number;
  max_projects: number;
  sort_order: number;
  is_active: boolean;
};

const EMPTY: PlanInput = {
  id: "",
  code: "",
  name_ar: "",
  name_en: "",
  description_ar: "",
  description_en: "",
  price_monthly: 0,
  price_yearly: 0,
  ai_requests_monthly: 0,
  search_requests_daily: 0,
  storage_mb: 0,
  max_projects: 1,
  sort_order: 0,
  is_active: true,
};

export function PlanDialog({ plan }: { plan?: Plan }) {
  const { t } = useI18n();
  const T = t.subscriptionsAdmin;
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<PlanInput>(() =>
    plan ? { ...plan, description_ar: plan.description_ar ?? "", description_en: plan.description_en ?? "" } : EMPTY,
  );
  const { pending, error, run } = useActionForm();
  const set = (k: keyof PlanInput, val: unknown) => setV((s) => ({ ...s, [k]: val }));

  const num = (k: keyof PlanInput, label: string) => (
    <div className="grid gap-2">
      <Label htmlFor={`pl-${k}`}>{label}</Label>
      <Input
        id={`pl-${k}`}
        type="number"
        min={0}
        dir="ltr"
        value={String(v[k] ?? "")}
        onChange={(e) => set(k, e.target.value)}
      />
    </div>
  );
  const txt = (k: keyof PlanInput, label: string, dir: "rtl" | "ltr" | "auto" = "auto") => (
    <div className="grid gap-2">
      <Label htmlFor={`pl-${k}`}>{label}</Label>
      <Input id={`pl-${k}`} dir={dir} value={String(v[k] ?? "")} onChange={(e) => set(k, e.target.value)} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {plan ? (
          <Button size="sm" variant="ghost" aria-label={T.editPlan}>
            <Pencil />
          </Button>
        ) : (
          <Button size="sm">
            <Plus /> {T.newPlan}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close} className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{plan ? T.editPlan : T.newPlan}</DialogTitle>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => savePlanAction(v), { success: T.saved, onSuccess: () => setOpen(false) });
          }}
        >
          <FormError message={error} />
          <div className="grid gap-4 sm:grid-cols-3">
            {txt("code", T.code, "ltr")}
            {txt("name_ar", T.nameAr, "rtl")}
            {txt("name_en", T.nameEn, "ltr")}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="pl-dar">{T.descriptionAr}</Label>
              <Textarea
                id="pl-dar"
                dir="rtl"
                rows={2}
                value={v.description_ar}
                onChange={(e) => set("description_ar", e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="pl-den">{T.descriptionEn}</Label>
              <Textarea
                id="pl-den"
                dir="ltr"
                rows={2}
                value={v.description_en}
                onChange={(e) => set("description_en", e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {num("price_monthly", T.priceMonthly)}
            {num("price_yearly", T.priceYearly)}
            {num("ai_requests_monthly", T.aiMonthly)}
            {num("search_requests_daily", T.searchDaily)}
            {num("storage_mb", T.storageMb)}
            {num("max_projects", T.maxProjects)}
            {num("sort_order", T.sortOrder)}
          </div>
          <label className="flex items-center gap-3 text-sm">
            <Switch checked={v.is_active} onCheckedChange={(c) => set("is_active", c)} />
            {T.active}
          </label>
          <Button type="submit" disabled={pending}>
            {t.common.save}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function GrantDialog({ plans }: { plans: { id: string; name: string }[] }) {
  const { t } = useI18n();
  const T = t.subscriptionsAdmin;
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [users, setUsers] = useState<{ id: string; full_name: string; email: string | null }[]>([]);
  const [profileId, setProfileId] = useState("");
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [period, setPeriod] = useState<"monthly" | "yearly">("monthly");
  const [periods, setPeriods] = useState("1");
  const { pending, error, run } = useActionForm();

  useEffect(() => {
    if (term.trim().length < 3) return;
    const handle = setTimeout(async () => {
      const res = await findPortalUsersAction(term);
      if (res.ok) setUsers(res.data ?? []);
    }, 300);
    return () => clearTimeout(handle);
  }, [term]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline">
          <UserPlus /> {T.grant}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={t.common.close}>
        <DialogHeader>
          <DialogTitle>{T.grant}</DialogTitle>
          <DialogDescription>{T.grantHint}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => grantSubscriptionAction({ profileId, planId, period, periods }), {
              success: T.granted,
              onSuccess: () => setOpen(false),
            });
          }}
        >
          <FormError message={error} />
          <div className="grid gap-2">
            <Label htmlFor="gr-user">{T.grantUser}</Label>
            <Input id="gr-user" value={term} onChange={(e) => setTerm(e.target.value)} autoComplete="off" />
            {users.length > 0 && (
              <NativeSelect aria-label={T.user} value={profileId} onChange={(e) => setProfileId(e.target.value)}>
                <option value="">—</option>
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name || u.email} {u.email ? `<${u.email}>` : ""}
                  </option>
                ))}
              </NativeSelect>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="gr-plan">{T.plan}</Label>
              <NativeSelect id="gr-plan" value={planId} onChange={(e) => setPlanId(e.target.value)}>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="gr-period">{T.period}</Label>
              <NativeSelect id="gr-period" value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}>
                <option value="monthly">{t.plans.monthly}</option>
                <option value="yearly">{t.plans.yearly}</option>
              </NativeSelect>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="gr-n">{T.periods}</Label>
              <Input
                id="gr-n"
                type="number"
                min={1}
                max={24}
                dir="ltr"
                value={periods}
                onChange={(e) => setPeriods(e.target.value)}
              />
            </div>
          </div>
          <Button type="submit" disabled={pending || !profileId || !planId}>
            {T.grant}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EndSubscriptionButton({ id }: { id: string }) {
  const { t } = useI18n();
  const { pending, run } = useActionForm();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => run(() => endSubscriptionAction({ subscriptionId: id }), { success: t.subscriptionsAdmin.ended })}
    >
      {t.subscriptionsAdmin.end}
    </Button>
  );
}

export function ExpireButton() {
  const { t } = useI18n();
  const { pending, run } = useActionForm();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() =>
        run(() => expireSubscriptionsAction(), {
          onSuccess: (d) => {
            toast.success(fmt(t.subscriptionsAdmin.expiredN, { n: d?.count ?? 0 }));
          },
        })
      }
    >
      {t.subscriptionsAdmin.expire}
    </Button>
  );
}
