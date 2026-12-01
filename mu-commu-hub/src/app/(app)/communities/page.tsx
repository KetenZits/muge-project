"use client";

import Link from "next/link";
import { ArrowRight, Users } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { useTranslation } from "@/hooks/use-translation";

export default function CommunitiesPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <PageHeader
        section="communities"
        title={t.pages.communities.title}
        subtitle={t.pages.communities.subtitle}
      />

      <EmptyState
        icon={Users}
        title={t.pages.communities.placeholderTitle}
        description={t.pages.communities.placeholderDescription}
        action={
          <Link
            href="/communities/badminton-salaya"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-subtle bg-canvas px-4 text-sm font-semibold text-ink transition-colors hover:border-brand-blue/40 hover:bg-brand-blue-tint hover:text-brand-blue"
          >
            <span>{t.actions.openSampleCommunity}</span>
            <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
          </Link>
        }
      />
    </div>
  );
}
