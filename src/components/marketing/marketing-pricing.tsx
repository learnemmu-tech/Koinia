"use client";

import { useState } from "react";
import { Check, Minus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { MARKETING_CONTACT_EMAIL, MARKETING_START_TRIAL_URL } from "@/config/marketing";
import {
  PLANS,
  PLAN_PROMOTION,
  PRO_PLUS_DISPLAY,
  formatInrAmount,
  formatOfferPlanPrice,
  getPlanComparisonGroups,
  getRegularPlanAmount,
  isPlanPromotionActive,
  isPromotionalPlanPrice,
  type PlanComparisonValue,
} from "@/lib/subscription/plans";
import { cn } from "@/lib/utils";
import type { BillingInterval, PlanId } from "@/types/subscription";

type MarketingPlanId = Extract<PlanId, "free" | "starter" | "professional">;

const AVAILABLE_PLAN_IDS: readonly MarketingPlanId[] = ["free", "starter", "professional"];

function OfferLabel() {
  return (
    <p className="text-xs font-medium uppercase tracking-[0.14em] text-primary">
      Christmas &amp; New Year Offer
    </p>
  );
}

function PlanPrice({
  planId,
  interval,
}: {
  planId: "free" | "starter" | "professional";
  interval: BillingInterval;
}) {
  const plan = PLANS[planId];
  if (planId === "free") {
    return (
      <p className="mt-6 font-heading text-3xl text-foreground">{formatOfferPlanPrice(plan, "monthly")}</p>
    );
  }
  const regular = getRegularPlanAmount(plan, interval);
  const promotional = isPromotionalPlanPrice(plan);
  return (
    <div className="mt-6 space-y-1">
      {promotional ? <OfferLabel /> : null}
      <p className="font-heading text-3xl text-foreground">{formatOfferPlanPrice(plan, interval)}</p>
      <p className="text-sm text-muted-foreground">
        {interval === "yearly" ? "Billed yearly" : "Billed monthly"}
        {promotional && regular != null ? (
          <>
            {" · "}
            <span className="line-through">{formatInrAmount(regular, interval)}</span> regular
          </>
        ) : null}
      </p>
    </div>
  );
}

export function MarketingPricingCards() {
  const promo = isPlanPromotionActive();
  const [interval, setInterval] = useState<BillingInterval>("monthly");
  return (
    <div className="space-y-8">
      {promo ? (
        <p className="rounded-[10px] border border-primary/25 bg-primary-subtle px-4 py-3 text-sm text-foreground">
          {PLAN_PROMOTION.label} offer through {PLAN_PROMOTION.end}. Regular prices begin {PLAN_PROMOTION.regularFrom}.
        </p>
      ) : null}
      <div className="inline-flex items-center rounded-full border border-border bg-background p-1">
        <button
          type="button"
          onClick={() => setInterval("monthly")}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm font-medium",
            interval === "monthly" ? "bg-primary-subtle text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
        >
          Monthly
        </button>
        <button
          type="button"
          onClick={() => setInterval("yearly")}
          className={cn(
            "rounded-full px-4 py-1.5 text-sm font-medium",
            interval === "yearly" ? "bg-primary-subtle text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
        >
          Yearly
        </button>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        {AVAILABLE_PLAN_IDS.map((planId) => {
          const plan = PLANS[planId];
          return (
          <article
            key={planId}
            className={cn(
              "flex flex-col rounded-[10px] border bg-card p-6 sm:p-8",
              plan.highlighted ? "border-primary shadow-modal" : "border-border"
            )}
            aria-labelledby={`plan-${planId}`}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 id={`plan-${planId}`} className="font-heading text-xl text-foreground">
                {plan.name}
              </h3>
              {plan.highlighted ? (
                <span className="rounded-full bg-primary-subtle px-2.5 py-0.5 text-xs font-semibold text-primary">
                  Recommended
                </span>
              ) : null}
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{plan.tagline}</p>
            <PlanPrice planId={planId} interval={interval} />
            <ul className="mt-6 flex-1 space-y-3">
              {plan.highlights.map((item) => (
                <li key={item} className="flex gap-3 text-sm text-foreground">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <Button asChild className="mt-8 w-full" variant={plan.highlighted ? "default" : "outline"}>
              <a href={MARKETING_START_TRIAL_URL}>
                {planId === "free" ? "Start Your Free Trial" : `Start with ${plan.name}`}
              </a>
            </Button>
          </article>
          );
        })}
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        {[
          { name: PRO_PLUS_DISPLAY.name, tagline: PRO_PLUS_DISPLAY.tagline },
          { name: PLANS.enterprise.name, tagline: PLANS.enterprise.tagline },
        ].map((plan) => (
          <article
            key={plan.name}
            className="flex flex-col gap-2 rounded-[10px] border border-dashed border-border-strong bg-surface-raised p-6"
          >
            <div className="flex items-center gap-3">
              <h3 className="font-heading text-lg text-foreground">{plan.name}</h3>
              <span className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                Coming soon
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              {plan.tagline}. Not available to purchase yet.{" "}
              <a
                className="text-primary underline-offset-4 hover:underline"
                href={`mailto:${MARKETING_CONTACT_EMAIL}?subject=${encodeURIComponent(`${plan.name} plan`)}`}
              >
                Contact us
              </a>{" "}
              to register interest.
            </p>
          </article>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">
        Prices are in Indian Rupees (INR), exclusive of applicable GST. Paid checkout is monthly through Razorpay.
        Annual billing is not available at checkout yet. Yearly amounts are shown for comparison.
      </p>
    </div>
  );
}

function ComparisonCell({ value }: { value: PlanComparisonValue }) {
  if (value === true || value === "Included") {
    return (
      <>
        <Check className="mx-auto size-4 text-success" aria-hidden="true" />
        <span className="sr-only">Included</span>
      </>
    );
  }
  if (value === false || value === "Not included" || value === "Not available") {
    return (
      <>
        <Minus className="mx-auto size-4 text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">{value === "Not available" ? "Not available" : "Not included"}</span>
      </>
    );
  }
  return <span>{value}</span>;
}

export function MarketingPlanComparison() {
  const groups = getPlanComparisonGroups();
  const columns = [
    { id: "free" as const, label: "Trial" },
    { id: "starter" as const, label: PLANS.starter.name },
    { id: "professional" as const, label: PLANS.professional.name, recommended: true },
    { id: "pro_plus" as const, label: `${PRO_PLUS_DISPLAY.name} (soon)` },
    { id: "enterprise" as const, label: `${PLANS.enterprise.name} (soon)` },
  ];

  return (
    <div className="overflow-x-auto rounded-[10px] border border-border bg-card pb-8">
      <table className="w-full min-w-[52rem] text-sm">
        <caption className="sr-only">Plan comparison by feature group</caption>
        <thead>
          <tr className="border-b border-border bg-surface-raised">
            <th
              scope="col"
              className="sticky left-0 z-10 bg-surface-raised px-4 py-3 text-left font-semibold text-foreground"
            >
              Feature
            </th>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className={cn(
                  "px-4 py-3 text-center font-semibold text-foreground",
                  column.recommended && "bg-primary-subtle/70 text-primary"
                )}
              >
                {column.label}
                {column.recommended ? (
                  <span className="mt-1 block text-[0.65rem] font-medium uppercase tracking-wider text-primary">
                    Recommended
                  </span>
                ) : null}
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((group) => (
          <tbody key={group.title}>
            <tr>
              <th
                colSpan={columns.length + 1}
                scope="colgroup"
                className="border-t border-border bg-background px-4 py-3 text-left font-heading text-sm text-foreground"
              >
                {group.title}
              </th>
            </tr>
            {group.rows.map((row) => (
              <tr key={row.label} className="border-b border-border last:border-0">
                <th
                  scope="row"
                  className="sticky left-0 bg-card px-4 py-3 text-left font-medium text-foreground"
                >
                  {row.label}
                </th>
                {columns.map((column) => (
                  <td
                    key={column.id}
                    className={cn(
                      "px-4 py-3 text-center text-muted-foreground",
                      column.recommended && "bg-primary-subtle/40"
                    )}
                  >
                    <ComparisonCell value={row.values[column.id]} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
