import { CatalogRouteLoading } from "@/components/worship/catalog-route-loading";

export default function PrayerRequestsLoading() {
  return (
    <CatalogRouteLoading
      ns="prayer"
      headingId="prayer-requests-heading"
      titleKey="wallTitle"
      showEyebrow={false}
    />
  );
}
