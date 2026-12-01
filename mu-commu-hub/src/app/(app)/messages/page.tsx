"use client";

import { MessageCircle } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { useTranslation } from "@/hooks/use-translation";

export default function MessagesPage() {
  const { t } = useTranslation();

  return (
    <div className="space-y-6">
      <PageHeader
        section="messages"
        title={t.pages.messages.title}
        subtitle={t.pages.messages.subtitle}
      />

      <EmptyState
        icon={MessageCircle}
        title={t.pages.messages.placeholderTitle}
        description={t.pages.messages.placeholderDescription}
      />
    </div>
  );
}
