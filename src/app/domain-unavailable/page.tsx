export default function DomainUnavailablePage() {
  return (
    <main className="mx-auto flex min-h-[70vh] max-w-lg flex-col justify-center gap-3 px-6 py-16">
      <p className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
        Custom domain
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">This domain is not connected</h1>
      <p className="text-sm text-muted-foreground">
        This hostname is not an active FaithSouls church website. If you just added DNS records,
        wait for DNS to update and verify the domain from church settings.
      </p>
    </main>
  );
}
