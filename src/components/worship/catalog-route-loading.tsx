import { getTranslations } from "next-intl/server";

import { ContentAreaLoading } from "@/components/content-area-loading";
import { pageContentClass, typePageTitleClass } from "@/lib/responsive-classes";

type CatalogLoadingNamespace =
  | "songs"
  | "sermons"
  | "articles"
  | "books"
  | "events"
  | "donations"
  | "prayer";

export async function CatalogRouteLoading({
  ns,
  headingId,
  titleKey = "title",
  showEyebrow = true,
}: {
  ns: CatalogLoadingNamespace;
  headingId: string;
  titleKey?: "title" | "wallTitle";
  showEyebrow?: boolean;
}) {
  const t = await getTranslations(ns);
  const eyebrow = showEyebrow ? t("eyebrow") : null;

  return (
    <section className={pageContentClass} aria-labelledby={headingId}>
      <header className="min-w-0 space-y-1">
        {eyebrow ?
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-primary/60">
            {eyebrow}
          </p>
        : null}
        <h1 id={headingId} className={typePageTitleClass}>
          {t(titleKey)}
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <ContentAreaLoading />
    </section>
  );
}
