"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, Globe, Loader2, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFirebaseAuth } from "@/context/firebase-auth-context";
import { firebaseAuth } from "@/lib/firebase-auth-service";
import { useAdminChurchId } from "@/hooks/use-admin-church-id";
import {
  churchDomainNotifyPlan,
  churchDomainRequestError,
  readChurchDomainResponse,
  shouldStartCustomDomainConnect,
} from "@/lib/custom-domains/client-fetch";
import type { CustomDomainStatus } from "@/lib/custom-domains/hostname";

type DnsRecord = {
  type: string;
  name: string;
  value: string;
  ttl?: number | null;
};

type DomainRecord = {
  id: string;
  hostname: string;
  isPrimary: boolean;
  status: CustomDomainStatus;
  verificationStatus: string;
  sslStatus: string;
  httpsStatusLabel?: string;
  dnsRecords: DnsRecord[];
  lastError: string | null;
  lastCheckedAt: string | null;
};

const STATUS_LABEL: Record<CustomDomainStatus, string> = {
  pending_dns: "Pending DNS configuration",
  pending_verification: "Pending verification",
  verified: "Verified",
  connecting: "Connecting",
  ssl_pending: "SSL provisioning",
  active: "Active",
  error: "Configuration error",
  failed: "Failed",
  disconnecting: "Disconnecting",
};

function statusVariant(status: CustomDomainStatus): "default" | "secondary" | "destructive" | "outline" {
  if (status === "active") return "default";
  if (status === "error" || status === "failed") return "destructive";
  return "secondary";
}

async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
  toast.success("Copied");
}

export function CustomDomainPanel() {
  const churchId = useAdminChurchId();
  const { user } = useFirebaseAuth();
  const [hostname, setHostname] = useState("");
  const [faithsoulsUrl, setFaithsoulsUrl] = useState<string | null>(null);
  const [domains, setDomains] = useState<DomainRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const connectInFlight = useRef(false);

  const load = useCallback(async () => {
    if (!churchId || !user) return;
    const token = await firebaseAuth.currentUser?.getIdToken();
    if (!token) return;
    setLoading(true);
    try {
      const res = await fetch(
        `/api/church-domains?churchId=${encodeURIComponent(churchId)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const parsed = await readChurchDomainResponse(res);
      const error = churchDomainRequestError(parsed, "Unable to load domains");
      if (error) {
        toast.error(error, { id: "church-domains-load" });
        return;
      }
      const faithsoulsUrl = parsed.body.faithsoulsUrl;
      const domains = parsed.body.domains;
      setFaithsoulsUrl(typeof faithsoulsUrl === "string" ? faithsoulsUrl : null);
      setDomains(Array.isArray(domains) ? (domains as DomainRecord[]) : []);
    } catch {
      toast.error("Unable to load domains.", { id: "church-domains-load" });
    } finally {
      setLoading(false);
    }
  }, [churchId, user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(action: string, extra?: Record<string, string>) {
    if (!churchId) return;
    if (connectInFlight.current) return;
    connectInFlight.current = true;
    const token = await firebaseAuth.currentUser?.getIdToken();
    if (!token) {
      connectInFlight.current = false;
      return;
    }
    setBusy(action + (extra?.domainId ?? ""));
    try {
      const res = await fetch("/api/church-domains", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action, churchId, ...extra }),
      });
      const parsed = await readChurchDomainResponse(res);
      const plan = churchDomainNotifyPlan(parsed);
      if (plan.error) {
        toast.error(plan.error);
        return;
      }
      if (plan.warning) toast.warning(plan.warning);
      else if (plan.success) toast.success("Domain updated");
      await load();
    } catch {
      toast.error("Unable to update the domain.");
    } finally {
      connectInFlight.current = false;
      setBusy(null);
    }
  }

  if (!churchId) {
    return <p className="text-sm text-muted-foreground">Select a church first.</p>;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-lg border bg-card p-4">
        <div className="flex items-start gap-3">
          <Globe className="mt-0.5 size-5 text-muted-foreground" />
          <div className="space-y-1">
            <p className="text-sm font-medium">FaithSouls public URL</p>
            <p className="break-all text-sm text-muted-foreground">
              {faithsoulsUrl ?? "Your church website stays available on FaithSouls."}
            </p>
            <p className="text-xs text-muted-foreground">
              Connecting a custom domain does not replace this URL. Visitors can keep using it if
              DNS is not ready.
            </p>
          </div>
        </div>
      </div>

      <form
        className="space-y-3 rounded-lg border p-4"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <Label htmlFor="custom-domain">Add a custom domain</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            id="custom-domain"
            value={hostname}
            autoComplete="off"
            onChange={(event) => setHostname(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
            placeholder="gracechurch.faithsouls.com"
            disabled={Boolean(busy)}
          />
          <Button
            type="button"
            disabled={Boolean(busy) || !hostname.trim()}
            onClick={() => {
              if (!shouldStartCustomDomainConnect("connect-click")) return;
              void post("add", { hostname });
            }}
          >
            {busy?.startsWith("add") ? <Loader2 className="size-4 animate-spin" /> : "Connect"}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Connect a domain you own (for example www.yourchurch.com) or a dedicated FaithSouls
          subdomain such as gracechurch.faithsouls.com. The platform origin faithsouls.com cannot
          be used, because it serves login, dashboard, and APIs. Do not transfer the domain.
          FaithSouls never asks for registrar passwords.
        </p>
        {process.env.NODE_ENV === "development" ?
          <p className="text-xs text-amber-700 dark:text-amber-400">
            Local routing simulation uses RFC 2606 hostnames such as revivechurch.test via
            CUSTOM_DOMAIN_DEV_MAPPINGS. Those names cannot be connected here and are ignored in
            production.
          </p>
        : null}
      </form>

      {loading ?
        <p className="text-sm text-muted-foreground">Loading domain status…</p>
      : domains.length === 0 ?
        <p className="text-sm text-muted-foreground">Not connected. Add a domain to get DNS instructions.</p>
      : domains.map((domain) => (
          <div key={domain.id} className="space-y-4 rounded-lg border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-medium">{domain.hostname}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Badge variant={statusVariant(domain.status)}>
                    {STATUS_LABEL[domain.status]}
                  </Badge>
                  <Badge variant="outline">
                    {domain.httpsStatusLabel ?? "SSL: unknown"}
                  </Badge>
                  {domain.isPrimary ? (
                    <Badge variant="outline">Primary</Badge>
                  ) : (
                    <Badge variant="outline">Secondary</Badge>
                  )}
                </div>
                {domain.status === "ssl_pending" ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    DNS is in place. The site stays offline until the provider reports the certificate as ready. Use Refresh after SSL is issued.
                  </p>
                ) : null}
                {domain.status === "active" ? (
                  <p className="mt-2 text-xs text-muted-foreground">
                    This hostname can serve the church website.
                    {domain.isPrimary
                      ? " It is the canonical address."
                      : " Visitors are redirected to the primary hostname."}
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={Boolean(busy)}
                  onClick={() => void post("refresh", { domainId: domain.id })}
                >
                  <RefreshCw className="mr-1 size-4" />
                  Refresh
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={Boolean(busy)}
                  onClick={() => void post("verify", { domainId: domain.id })}
                >
                  <ShieldCheck className="mr-1 size-4" />
                  Verify
                </Button>
                {domain.status === "active" && !domain.isPrimary ?
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={Boolean(busy)}
                    onClick={() => void post("primary", { domainId: domain.id })}
                  >
                    Set primary
                  </Button>
                : null}
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button type="button" variant="destructive" size="sm" disabled={Boolean(busy)}>
                      <Trash2 className="mr-1 size-4" />
                      Disconnect
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Disconnect {domain.hostname}?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This removes the domain from FaithSouls routing. Your church website on the
                        FaithSouls URL is unchanged. You can connect the domain again later after
                        verification.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => void post("disconnect", { domainId: domain.id })}
                      >
                        Disconnect
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>

            {domain.lastError ?
              <p className="text-sm text-destructive">{domain.lastError}</p>
            : null}

            {domain.dnsRecords.length > 0 ?
              <div className="space-y-2">
                <p className="text-sm font-medium">DNS records from Vercel</p>
                <p className="text-xs text-muted-foreground">
                  Add these at your registrar. Do not delete unrelated records. DNS can take time
                  to update. Conflicting A or CNAME records for the same host can prevent
                  verification.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Type</th>
                        <th className="py-2 pr-3 font-medium">Name</th>
                        <th className="py-2 pr-3 font-medium">Value</th>
                        <th className="py-2 font-medium" />
                      </tr>
                    </thead>
                    <tbody>
                      {domain.dnsRecords.map((record) => (
                        <tr key={`${record.type}-${record.name}-${record.value}`} className="border-b">
                          <td className="py-2 pr-3">{record.type}</td>
                          <td className="py-2 pr-3">{record.name}</td>
                          <td className="max-w-[18rem] truncate py-2 pr-3 font-mono text-xs">
                            {record.value}
                          </td>
                          <td className="py-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => void copyText(record.value)}
                            >
                              <Copy className="size-4" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            : <p className="text-sm text-muted-foreground">
                Refresh status after saving DNS records. FaithSouls will not mark the domain active
                until Vercel confirms ownership and configuration.
              </p>}

            {domain.status === "active" ?
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Check className="size-4" />
                Visitors can open https://{domain.hostname}
              </p>
            : null}
          </div>
        ))}
    </div>
  );
}
