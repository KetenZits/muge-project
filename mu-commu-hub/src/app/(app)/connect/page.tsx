"use client";

import { Compass, Plus } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ModeBadge } from "@/components/shared/mode-badge";
import { PageHeader } from "@/components/shared/page-header";
import { useTranslation } from "@/hooks/use-translation";
import { useUiStore } from "@/stores/ui-store";

export default function ConnectPage() {
  const { t } = useTranslation();
  const openCreateModal = useUiStore((s) => s.openCreateModal);

  return (
    <div className="space-y-6">
      <PageHeader
        section="connect"
        title={t.pages.connect.title}
        subtitle={t.pages.connect.subtitle}
        actions={
          <button
            type="button"
            onClick={() => openCreateModal("listing")}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover"
          >
            <Plus className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.actions.createListing}</span>
          </button>
        }
      />

      {/* Dual-Mode Preview Panels */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="rounded-card border border-border-subtle bg-surface-card p-5 sm:p-6">
          <ModeBadge mode="casual" />
          <h2 className="mt-3 text-base font-semibold tracking-tight text-ink">
            {t.pages.connect.casualTabHeading}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-ink">
            {t.modes.casualDescription}
          </p>
        </section>

        <section className="rounded-card border border-border-subtle bg-surface-card p-5 sm:p-6">
          <ModeBadge mode="serious" />
          <h2 className="mt-3 text-base font-semibold tracking-tight text-ink">
            {t.pages.connect.seriousTabHeading}
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-muted-ink">
            {t.modes.seriousDescription}
          </p>
        </section>
      </div>

      <EmptyState
        icon={Compass}
        title={t.pages.connect.placeholderTitle}
        description={t.pages.connect.placeholderDescription}
      />
    </div>
  );
}
