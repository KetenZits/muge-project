"use client";

import { Camera, Globe } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { useTranslation } from "@/hooks/use-translation";
import { cn } from "@/lib/utils";

export function ProfileScaffold({ username }: { username: string }) {
  const { t, locale, setLocale } = useTranslation();
  const decodedUsername = decodeURIComponent(username);

  return (
    <div className="space-y-6">
      <PageHeader
        section="profile"
        title={`@${decodedUsername}`}
        subtitle={t.pages.profile.subtitle}
      />

      {/* Bilingual Language Setting Preview */}
      <section className="flex flex-col gap-4 rounded-card border border-border-subtle bg-surface-card p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="min-w-0 space-y-1">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
            <Globe className="size-4 text-brand-blue" aria-hidden="true" />
            <span>{t.pages.profile.languageSettingsTitle}</span>
          </h2>
          <p className="max-w-[60ch] text-sm text-muted-ink">
            {t.pages.profile.languageSettingsDescription}
          </p>
        </div>

        <div
          role="group"
          aria-label={t.common.languageLabel}
          className="inline-grid shrink-0 grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-canvas p-1"
        >
          <button
            type="button"
            onClick={() => setLocale("th")}
            aria-pressed={locale === "th"}
            className={cn(
              "min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors",
              locale === "th"
                ? "bg-surface-card text-brand-blue shadow-xs"
                : "text-muted-ink hover:text-ink",
            )}
          >
            ไทย (TH)
          </button>
          <button
            type="button"
            onClick={() => setLocale("en")}
            aria-pressed={locale === "en"}
            className={cn(
              "min-h-11 rounded-lg px-4 text-sm font-semibold transition-colors",
              locale === "en"
                ? "bg-surface-card text-brand-blue shadow-xs"
                : "text-muted-ink hover:text-ink",
            )}
          >
            English (EN)
          </button>
        </div>
      </section>

      <EmptyState
        icon={Camera}
        title={t.pages.profile.galleryTitle}
        description={t.pages.profile.galleryDescription}
      />
    </div>
  );
}
