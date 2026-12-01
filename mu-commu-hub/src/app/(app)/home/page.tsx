"use client";

import { CalendarDays, CalendarPlus } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ModeBadge } from "@/components/shared/mode-badge";
import { PageHeader } from "@/components/shared/page-header";
import { useTranslation } from "@/hooks/use-translation";
import { useUiStore } from "@/stores/ui-store";

export default function HomeCalendarPage() {
  const { t } = useTranslation();
  const openCreateModal = useUiStore((s) => s.openCreateModal);

  return (
    <div className="space-y-6">
      <PageHeader
        section="home"
        title={t.pages.home.title}
        subtitle={t.pages.home.subtitle}
        actions={
          <button
            type="button"
            onClick={() => openCreateModal("event")}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover"
          >
            <CalendarPlus className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.actions.createEvent}</span>
          </button>
        }
      />

      {/* Dual-Mode Semantic Token Preview */}
      <section className="rounded-card border border-border-subtle bg-surface-card p-5 sm:p-6">
        <h2 className="text-base font-semibold tracking-tight text-ink">
          {t.pages.home.tokenPreviewHeading}
        </h2>
        <p className="mt-1 max-w-[65ch] text-sm text-muted-ink">
          {t.pages.home.tokenPreviewNote}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-border-subtle pt-4 md:grid-cols-2">
          <div className="space-y-2">
            <ModeBadge mode="casual" />
            <p className="text-sm leading-relaxed text-muted-ink">
              {t.modes.casualDescription}
            </p>
          </div>
          <div className="space-y-2">
            <ModeBadge mode="serious" />
            <p className="text-sm leading-relaxed text-muted-ink">
              {t.modes.seriousDescription}
            </p>
          </div>
        </div>
      </section>

      <EmptyState
        icon={CalendarDays}
        title={t.pages.home.placeholderTitle}
        description={t.pages.home.placeholderDescription}
      />
    </div>
  );
}
