"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { LoginForm } from "./login-form";
import { OtpLoginForm } from "./otp-login-form";

const TABS = ["password", "phone"] as const;
type Tab = (typeof TABS)[number];

export function LoginTabs({ callbackUrl }: { callbackUrl?: string }) {
  const t = useTranslations("auth.tabs");
  const [tab, setTab] = useState<Tab>("password");

  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" className="grid grid-cols-2 rounded-lg bg-slate-100 p-1">
        {TABS.map((key) => (
          <button
            key={key}
            id={`login-tab-${key}`}
            type="button"
            role="tab"
            aria-selected={tab === key}
            aria-controls={`login-panel-${key}`}
            onClick={() => setTab(key)}
            className={cn(
              "h-9 rounded-md text-sm font-medium transition-colors",
              tab === key
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900",
            )}
          >
            {t(key)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`login-panel-${tab}`} aria-labelledby={`login-tab-${tab}`}>
        {tab === "password" ? (
          <LoginForm callbackUrl={callbackUrl} />
        ) : (
          <OtpLoginForm callbackUrl={callbackUrl} />
        )}
      </div>
    </div>
  );
}
