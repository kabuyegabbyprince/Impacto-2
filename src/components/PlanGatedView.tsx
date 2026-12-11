import React, { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Lock,
  ArrowUpRight,
  Check,
  Crown,
  ShieldCheck,
  Eye,
  EyeOff
} from "lucide-react";
import { useOrgStore } from "../store/orgStore";
import { useCurrencyStore } from "../store/currencyStore";
import { Button } from "./ui";
import {
  SubscriptionTier,
  ImpactFeatureKey,
  FeatureAccessResult,
  canAccessFeature,
  getOrgSubscriptionLifecycle,
  getTierDefinition
} from "../lib/subscriptionMatrix";

interface PlanGatedViewProps {
  requiredTier?: SubscriptionTier | string;
  featureKey?: ImpactFeatureKey;
  children: React.ReactNode;
  customMessage?: string;
  featureName?: string;
  standalone?: boolean;
}

export const PlanGatedView: React.FC<PlanGatedViewProps> = ({
  requiredTier = "growth",
  featureKey,
  children,
  customMessage,
  featureName,
  standalone = false
}: PlanGatedViewProps) => {
  const { t } = useTranslation();
  const { activeOrg } = useOrgStore();
  const { formatAmount, convertToRWF } = useCurrencyStore();
  const [isPeeking, setIsPeeking] = useState(false);

  const resolvedFeatureName = featureName || t("plans.default_feature_name", "This feature");

  // Evaluate feature access based on authoritative lifecycle effectiveTier
  const lifecycle = getOrgSubscriptionLifecycle(activeOrg);
  const tierRank: Record<string, number> = {
    free: 1,
    starter: 2,
    growth: 3,
    pro: 4,
    enterprise: 4
  };
  const currentOrgTier = (lifecycle.effectiveTier || "free").toLowerCase();
  const currentRank = tierRank[currentOrgTier] || 1;
  const targetReqTier = (requiredTier || "growth").toLowerCase();
  const targetReqRank = tierRank[targetReqTier] || 3;

  const accessResult: FeatureAccessResult = featureKey
    ? canAccessFeature(activeOrg, featureKey)
    : {
        allowed: currentRank >= targetReqRank,
        requiredTier: (requiredTier || "growth") as SubscriptionTier
      };

  if (accessResult.allowed) {
    return <>{children}</>;
  }

  const targetTier = accessResult.requiredTier || requiredTier;
  const tierDetails = getTierDefinition(targetTier as string);
  const localizedTierName = t(`plans.tier_name_${tierDetails?.id || "growth"}`, tierDetails?.name || "Growth Plan");
  const priceUsd = tierDetails?.priceUsd || 25;
  const priceRwfFormatted = formatAmount(convertToRWF(priceUsd, "USD"), "RWF");

  return (
    <div className="relative w-full min-h-[520px] rounded-2xl overflow-hidden border border-slate-200/80 dark:border-slate-800/80">
      {/* Floating Glassmorphic Banner when user chooses to inspect/peek underlying data */}
      {isPeeking && (
        <div className="sticky top-3 z-30 mx-3 sm:mx-6 mb-3 p-3 sm:p-3.5 rounded-2xl bg-white/85 dark:bg-slate-900/90 backdrop-blur-xl border border-emerald-500/30 shadow-xl flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                {t("plans.peek_mode_title", "Preserved Workspace View (Read-Only Inspection)")}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {t("plans.peek_mode_desc", "All records, tables, and data are securely preserved. Upgrade to unlock full write access.")}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsPeeking(false)}
              className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-1.5 transition cursor-pointer shadow-3xs"
            >
              <EyeOff className="h-3.5 w-3.5 text-slate-500" />
              <span>{t("plans.return_to_gate", "Show Upgrade Info")}</span>
            </button>
            <Link to="/dashboard/settings?tab=subscription">
              <Button className="h-8 px-3.5 bg-[#156c45] hover:bg-[#115737] text-white text-xs font-bold rounded-xl flex items-center gap-1 shadow-xs">
                <span>{t("plans.upgrade", "Upgrade")}</span>
                <ArrowUpRight className="h-3 w-3" />
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* Real content rendered in background (clearly visible so user is assured data is 100% preserved) */}
      <div
        className={`p-6 transition-all duration-300 ${
          isPeeking
            ? "pointer-events-auto select-auto filter-none opacity-100"
            : "pointer-events-none select-none filter blur-[1px] opacity-70"
        }`}
      >
        {children}
      </div>

      {/* Frosted Glassmorphism Layer overlaying the real content - Floating in center of workspace, leaving header and sidebar unblurred */}
      {!isPeeking && (
        <div
          className={`fixed top-16 right-0 bottom-0 z-30 bg-slate-950/30 dark:bg-black/50 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto ${
            standalone ? "left-0" : "left-0 md:left-56"
          }`}
        >
          <div className="max-w-xl w-full bg-white/85 dark:bg-slate-900/90 backdrop-blur-2xl border border-white/60 dark:border-white/10 p-6 sm:p-8 rounded-3xl shadow-2xl flex flex-col items-center text-center min-w-0 transition-all animate-in fade-in zoom-in-95 duration-200 my-auto">
            {/* Lock Icon */}
            <div className="mb-3">
              <div className="h-12 w-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-[#156c45] dark:text-emerald-400 flex items-center justify-center shadow-3xs">
                <Lock className="h-6 w-6" />
              </div>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold font-display text-slate-900 dark:text-white leading-tight break-words max-w-full">
              {t("plans.feature_access_title", "{{feature}} Access", { feature: resolvedFeatureName })}
            </h2>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-2 max-w-md font-normal leading-relaxed break-words">
              {customMessage ||
                accessResult.message ||
                t(
                  "plans.upgrade_prompt",
                  "This capability requires the {{tier}}. Upgrade your workspace subscription to unlock full operational access.",
                  { tier: localizedTierName, feature: resolvedFeatureName }
                )}
            </p>

            {/* Focused Plan Upgrade Card with Large RWF Pricing */}
            <div className="w-full mt-5 bg-white/70 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 p-5 rounded-2xl text-left shadow-sm min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5 min-w-0 break-words">
                  <Crown className="h-4 w-4 text-amber-500 shrink-0" />
                  <span>{localizedTierName}</span>
                </h3>
                <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 rounded-md shrink-0">
                  {tierDetails?.memberLimit === Infinity
                    ? t("plans.unlimited_members", "Unlimited Members")
                    : t("plans.up_to_members_count", "Up to {{count}} Members", { count: tierDetails?.memberLimit || 500 })}
                </span>
              </div>

              {/* RWF in large primary text, USD in secondary sub-line */}
              <div className="mb-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-xl sm:text-2xl font-black font-display text-slate-900 dark:text-white tracking-tight">
                    {priceRwfFormatted}
                  </span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    / {t("plans.month", "month")}
                  </span>
                </div>
                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  (${priceUsd} USD / month)
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 mb-3 leading-relaxed break-words">
                {t(
                  `plans.tier_tagline_${tierDetails?.id || "growth"}`,
                  tierDetails?.tagline || "Expanded operational capacity and governance tools for cooperatives."
                )}
              </p>

              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-200/80 dark:border-slate-700/80 pt-3">
                {(tierDetails?.coreFeatures || []).slice(0, 4).map((feat, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="h-3.5 w-3.5 text-[#156c45] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span className="text-xs font-normal min-w-0 break-words">{feat}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 pt-3 border-t border-slate-200/80 dark:border-slate-700/80 flex flex-col sm:flex-row gap-2">
                <Link to="/dashboard/settings?tab=subscription" className="flex-1 min-w-0">
                  <Button
                    className="w-full bg-[#156c45] hover:bg-[#115737] text-white font-bold text-xs h-10 rounded-xl flex items-center justify-center gap-1.5 shadow-md"
                  >
                    <span className="truncate">
                      {t("plans.upgrade_to_tier", "Upgrade to {{tier}}", { tier: localizedTierName })} ({priceRwfFormatted})
                    </span>
                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                  </Button>
                </Link>
                <Link to="/dashboard/settings?tab=subscription" className="shrink-0">
                  <Button
                    variant="outline"
                    className="w-full sm:w-auto text-xs h-10 px-4 rounded-xl font-bold border-slate-300 dark:border-slate-700"
                  >
                    {t("plans.all_plans", "All Plans")}
                  </Button>
                </Link>
              </div>
            </div>

            {/* Interactive Peek Data Action */}
            <button
              type="button"
              onClick={() => setIsPeeking(true)}
              className="mt-4 flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:text-emerald-800 dark:hover:text-emerald-300 hover:underline transition cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{t("plans.peek_background_action", "Peek at your preserved records in background")}</span>
            </button>

            {/* Informational Footer Assuring Data Preservation */}
            <div className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-700 dark:text-slate-200 font-medium text-center bg-emerald-50/80 dark:bg-emerald-950/60 p-3 rounded-xl border border-emerald-200/70 dark:border-emerald-800/70 w-full">
              <ShieldCheck className="h-4 w-4 text-[#156c45] dark:text-emerald-400 shrink-0" />
              <span className="break-words">
                {t("plans.data_preserved_footer", "All existing workspace records and members remain safely preserved in the system.")}
              </span>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};
