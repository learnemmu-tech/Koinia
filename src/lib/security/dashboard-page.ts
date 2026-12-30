export function firstSearchParam(
  value: string | string[] | undefined
): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export function buildSecurityDashboardHref(
  basePath: string,
  params: Record<string, string>,
  page: number
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value.trim()) search.set(key, value.trim());
  }
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export function readSecurityDashboardFilters(
  raw: Record<string, string | string[] | undefined>
) {
  return {
    q: firstSearchParam(raw.q),
    severity: firstSearchParam(raw.severity),
    category: firstSearchParam(raw.category),
    eventType: firstSearchParam(raw.eventType),
    outcome: firstSearchParam(raw.outcome),
    organizationId: firstSearchParam(raw.organizationId),
    churchId: firstSearchParam(raw.churchId),
    from: firstSearchParam(raw.from),
    to: firstSearchParam(raw.to),
    page: Number.parseInt(firstSearchParam(raw.page), 10) || 1,
  };
}
