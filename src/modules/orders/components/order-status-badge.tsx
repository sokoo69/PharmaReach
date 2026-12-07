"use client";

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { OrderStatus } from "../schema";

const TONE = {
  PENDING: "brand",
  CREDIT_HOLD: "warning",
  CONFIRMED: "brand",
  DISPATCHED: "brand",
  DELIVERED: "neutral",
  CANCELLED: "danger",
  REJECTED: "danger",
} as const;

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const t = useTranslations("orders.status");
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}
