import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { LegalDocumentReader } from "@/components/legal/legal-document-reader";
import { PrivacyRequestForm } from "@/components/legal/privacy-request-form";
import { LOCALE_COOKIE, parseLocale } from "@/i18n/config";
import { getLegalDraft } from "@/legal/documents";
import { LEGAL_DOCUMENT_SLUGS, isLegalDocumentSlug, legalDocumentPath } from "@/legal/paths";
import { legalDocumentRobots } from "@/legal/publication";
import { LEGAL_PRESENTATION } from "@/legal/presentation";
import { resolveReadableDocument } from "@/legal/resolve-document";
import { getPublishedLegalVersion } from "@/lib/legal/repository";
import { MARKETING_ORIGIN } from "@/lib/marketing/host-routing";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return LEGAL_DOCUMENT_SLUGS.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const published = await getPublishedLegalVersion(slug);
  const document = resolveReadableDocument(slug, published);
  if (!document || !isLegalDocumentSlug(slug)) return { title: "Legal" };
  const presentation = LEGAL_PRESENTATION[slug];
  const canonical = `${MARKETING_ORIGIN}${legalDocumentPath(slug)}`;
  const description = presentation.summary ?? document.summary;
  return {
    title: presentation.title,
    description,
    robots: legalDocumentRobots(document.publication),
    alternates: { canonical },
    openGraph: {
      title: presentation.title,
      description,
      url: canonical,
      siteName: "FaithSouls",
      type: "website",
    },
  };
}

export default async function LegalDocumentPage({ params }: Props) {
  const { slug } = await params;
  if (!isLegalDocumentSlug(slug) || !getLegalDraft(slug)) notFound();
  const published = await getPublishedLegalVersion(slug);
  const document = resolveReadableDocument(slug, published);
  if (!document) notFound();

  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const languageNote =
    locale === "en" || document.locale === locale
      ? null
      : "The authoritative text of this document is English. A reviewed translation for the selected language is not available.";

  const presentation = LEGAL_PRESENTATION[slug];
  // Skip anything the document text already links to, so no link appears twice.
  const linked = new Set(
    document.sections.flatMap((section) =>
      section.blocks.flatMap((block) => (block.type === "links" ? block.items.map((item) => item.href) : []))
    )
  );
  const related = presentation.related
    .map((item) => ({ href: legalDocumentPath(item), label: LEGAL_PRESENTATION[item].title }))
    .filter((item) => !linked.has(item.href));

  return (
    <LegalDocumentReader
      title={presentation.title}
      summary={presentation.summary ?? document.summary}
      versionLabel={document.versionLabel}
      effectiveOn={document.effectiveOn}
      updatedOn={document.updatedOn}
      authoritativeLanguageNote={languageNote}
      sections={document.sections}
      related={related}
      lead={slug === "privacy-rights" ? <PrivacyRequestForm /> : null}
    />
  );
}
