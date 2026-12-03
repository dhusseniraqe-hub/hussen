import "server-only";
import { serviceOptions } from "@/features/services/queries";
import { todayInBaghdad } from "@/lib/i18n/dates";
import type { OrderInput } from "@/lib/validation/operations";
import type { Tables } from "@/types/database";
import { assignableStaff, defaultDepositPercent } from "./queries";

export async function loadOrderFormData() {
  const [services, staff, depositPercent] = await Promise.all([
    serviceOptions(),
    assignableStaff(),
    defaultDepositPercent(),
  ]);
  return { services, staff, depositPercent };
}

export function emptyOrderInput(customerId = ""): OrderInput {
  return {
    customerId,
    serviceId: "",
    title: "",
    details: "",
    academicLevel: "",
    pages: "",
    language: "",
    orderDate: todayInBaghdad(),
    dueDate: "",
    assignedTo: "",
    priority: "normal",
    price: "0",
    discount: "0",
    depositRequired: "0",
  };
}

export function orderToInput(o: Tables<"orders">): OrderInput {
  return {
    customerId: o.customer_id,
    serviceId: o.service_id ?? "",
    title: o.title,
    details: o.details ?? "",
    academicLevel: o.academic_level ?? "",
    pages: o.pages?.toString() ?? "",
    language: (o.language ?? "") as OrderInput["language"],
    orderDate: o.order_date,
    dueDate: o.due_date ?? "",
    assignedTo: o.assigned_to ?? "",
    priority: o.priority,
    price: String(o.price),
    discount: String(o.discount),
    depositRequired: String(o.deposit_required),
  };
}
