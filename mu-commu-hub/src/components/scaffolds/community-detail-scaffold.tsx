"use client";

import Link from "next/link";
import { ArrowLeft, MessageSquarePlus, Users } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { useTranslation } from "@/hooks/use-translation";
import { useUiStore } from "@/stores/ui-store";

function formatSlugTitle(slug: string): string {
  return decodeURIComponent(slug)
    .split("-")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function CommunityDetailScaffold({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const openCreateModal = useUiStore((s) => s.openCreateModal);
  const displayTitle = formatSlugTitle(slug) || t.pages.communities.title;

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/communities"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium text-muted-ink transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden="true" />
          <span>{t.actions.backToCommunities}</span>
        </Link>
      </div>

      <PageHeader
        section="communities"
        title={displayTitle}
        subtitle={t.pages.communityDetail.subtitle}
        actions={
          <button
            type="button"
            onClick={() => openCreateModal("post")}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-blue px-4 text-sm font-semibold text-white transition-colors hover:bg-brand-blue-hover"
          >
            <MessageSquarePlus className="size-4 shrink-0" aria-hidden="true" />
            <span>{t.actions.createPost}</span>
          </button>
        }
      />

      <EmptyState
        icon={Users}
        title={t.pages.communityDetail.placeholderTitle}
        description={t.pages.communityDetail.placeholderDescription}
      />
    </div>
  );
}
