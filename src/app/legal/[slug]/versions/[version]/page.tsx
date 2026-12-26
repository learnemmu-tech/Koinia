import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LegalDocumentReader } from "@/components/legal/legal-document-reader";
import { getLegalDraft } from "@/legal/documents";
import { isLegalDocumentSlug, legalDocumentPath } from "@/legal/paths";
import { getReadableLegalVersion } from "@/lib/legal/repository";
import { MARKETING_ORIGIN } from "@/lib/marketing/host-routing";

type Props = { params: Promise<{ slug: string; version: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!isLegalDocumentSlug(slug)) return { title: "Legal", robots: { index: false, follow: true } };
  const canonical = `${MARKETING_ORIGIN}${legalDocumentPath(slug)}`;
  return {
    robots: { index: false, follow: true },
    alternates: { canonical },
    openGraph: {
      url: canonical,
      siteName: "FaithSouls",
      type: "website",
    },
  };
}

export default async function HistoricalLegalPage({ params }: Props) {
  const { slug, version } = await params;
  if (!getLegalDraft(slug)) notFound();
  const stored = await getReadableLegalVersion(slug, decodeURIComponent(version));
  if (!stored) notFound();
  return (
    <LegalDocumentReader
      title={stored.title}
      summary={stored.summary}
      versionLabel={stored.versionLabel}
      effectiveOn={stored.effectiveOn?.slice(0, 10) ?? null}
      updatedOn={stored.publishedAt?.slice(0, 10) ?? null}
      authoritativeLanguageNote="The authoritative language of the stored version is the language recorded on that version."
      sections={stored.sections}
      related={[]}
    />
  );
}
