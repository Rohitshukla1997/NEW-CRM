"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Calendar,
  CheckCircle2,
  Copy,
  Globe,
  Link2,
  Lock,
  RefreshCw,
  Share2,
  ShoppingBag,
  Unplug,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type PlatformKey =
  | "GOOGLE_CALENDAR"
  | "GOOGLE_ADS"
  | "META_ADS"
  | "LINKEDIN_ADS"
  | "FLIPKART"
  | "AMAZON";

interface IntegrationItem {
  platform: PlatformKey;
  status: "CONNECTED" | "DISCONNECTED";
  accountLabel: string;
  pageId: string;
  pageName: string;
  clientId: string;
  webhookKey: string;
  webhookUrl: string;
  syncedCount: number;
  lastSyncedAt: string | null;
  hasSecret: boolean;
}

const PLATFORM_META: Record<
  PlatformKey,
  { title: string; subtitle: string; icon: React.ReactNode }
> = {
  GOOGLE_CALENDAR: {
    title: "Google Calendar & Reminders",
    subtitle: "Auto-sync appointments & installation dates for your department.",
    icon: <Calendar className="h-5 w-5 text-blue-600" />,
  },
  GOOGLE_ADS: {
    title: "Google Ads Lead Form",
    subtitle: "Isolated L4 webhook URL & google_key for Google Ads lead capture.",
    icon: <Globe className="h-5 w-5 text-amber-600" />,
  },
  META_ADS: {
    title: "Meta (FB & IG) Instant Forms",
    subtitle: "Page Access Token & isolated L4 leadgen webhook.",
    icon: <Share2 className="h-5 w-5 text-indigo-600" />,
  },
  LINKEDIN_ADS: {
    title: "LinkedIn Ads",
    subtitle: "OAuth2 & Lead Gen Form webhook scoped to your L4 account.",
    icon: <Link2 className="h-5 w-5 text-sky-700" />,
  },
  FLIPKART: {
    title: "Flipkart Seller API",
    subtitle: "Encrypted App ID & Secret for Flipkart order/lead sync.",
    icon: <ShoppingBag className="h-5 w-5 text-yellow-600" />,
  },
  AMAZON: {
    title: "Amazon SP-API",
    subtitle: "Encrypted LWA Client Secret & Refresh Token per L4 head.",
    icon: <ShoppingBag className="h-5 w-5 text-orange-600" />,
  },
};

export default function ConnectSocialMediaPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [connectPlatform, setConnectPlatform] = useState<PlatformKey | null>(null);
  const [accountLabel, setAccountLabel] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [pageId, setPageId] = useState("");
  const [pageName, setPageName] = useState("");
  const [saving, setSaving] = useState(false);

  const { data, isLoading, error } = useQuery<{
    data: IntegrationItem[];
    owner: { id: string; name: string; department: string; orgUnitName: string };
  }>({
    queryKey: ["l4-social-integrations"],
    queryFn: async () => {
      const res = await fetch("/api/v1/pipeline/social");
      if (res.status === 403) {
        throw new Error("FORBIDDEN_L4_ONLY");
      }
      if (!res.ok) throw new Error("Failed to load integrations");
      return res.json();
    },
    retry: false,
  });

  useEffect(() => {
    if (error instanceof Error && error.message === "FORBIDDEN_L4_ONLY") {
      toast.error("Access restricted to Level 4 (Department Head) only");
      router.replace("/dashboard/leads");
    }
  }, [error, router]);

  const items = data?.data ?? [];
  const owner = data?.owner;

  const openConnect = (item: IntegrationItem) => {
    setConnectPlatform(item.platform);
    setAccountLabel(item.accountLabel);
    setClientId(item.clientId);
    setClientSecret("");
    setAccessToken("");
    setPageId(item.pageId);
    setPageName(item.pageName);
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!connectPlatform) return;
    setSaving(true);
    try {
      const res = await fetch("/api/v1/pipeline/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "connect",
          platform: connectPlatform,
          accountLabel,
          clientId,
          clientSecret,
          accessToken,
          pageId,
          pageName,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to connect");
        return;
      }
      toast.success(`${PLATFORM_META[connectPlatform].title} connected (L4 isolated)`);
      setConnectPlatform(null);
      await queryClient.invalidateQueries({ queryKey: ["l4-social-integrations"] });
    } finally {
      setSaving(false);
    }
  };

  const handleTestSync = async (platform: PlatformKey) => {
    const res = await fetch("/api/v1/pipeline/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "test_lead", platform }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Test sync failed");
      return;
    }
    toast.success("Test lead created inside your L4 department scope");
    await queryClient.invalidateQueries({ queryKey: ["l4-social-integrations"] });
    await queryClient.invalidateQueries({ queryKey: ["pipeline-leads"] });
  };

  const handleDisconnect = async (platform: PlatformKey) => {
    if (!confirm(`Disconnect ${PLATFORM_META[platform].title}?`)) return;
    const res = await fetch(`/api/v1/pipeline/social?platform=${platform}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Disconnect failed");
      return;
    }
    toast.success("Disconnected");
    await queryClient.invalidateQueries({ queryKey: ["l4-social-integrations"] });
  };

  const copyWebhook = (relativeUrl: string) => {
    const full = `${window.location.origin}${relativeUrl}`;
    navigator.clipboard.writeText(full);
    toast.success("L4 Webhook URL copied");
  };

  if (error instanceof Error && error.message === "FORBIDDEN_L4_ONLY") {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <Share2 className="h-5 w-5 text-[#2874f0]" />
              Connect Social Media &amp; Integrations
            </h1>
            <Badge className="bg-slate-900 text-white text-xs">
              <Lock className="h-3 w-3 mr-1" />
              Strictly Level 4 Isolated
            </Badge>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Isolated credentials, OAuth tokens, and webhook URLs for{" "}
            <strong className="text-slate-800">
              {owner?.name ?? "Department Head"} ({owner?.department ?? ""})
            </strong>
            . Other L4 heads cannot view or overwrite your connections.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading L4 isolated integrations...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const meta = PLATFORM_META[item.platform];
            const connected = item.status === "CONNECTED";
            return (
              <div
                key={item.platform}
                className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="h-10 w-10 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-center">
                        {meta.icon}
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900">
                          {meta.title}
                        </h3>
                        <Badge
                          variant="outline"
                          className={`mt-1 text-[10px] ${
                            connected
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {connected ? (
                            <span className="flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" /> CONNECTED
                            </span>
                          ) : (
                            "DISCONNECTED"
                          )}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-500">{meta.subtitle}</p>

                  {connected && (
                    <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Synced Leads:</span>
                        <strong className="text-slate-900">{item.syncedCount}</strong>
                      </div>
                      {item.webhookKey && (
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Key:</span>
                          <code className="font-mono text-[10px] text-slate-800">
                            {item.webhookKey}
                          </code>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => copyWebhook(item.webhookUrl)}
                        className="w-full flex items-center justify-center gap-1 rounded border border-slate-200 bg-white py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Copy className="h-3 w-3" />
                        Copy L4 Webhook URL
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <Button
                    size="sm"
                    variant={connected ? "outline" : "default"}
                    className={`flex-1 text-xs ${
                      !connected ? "bg-[#1e2330] hover:bg-[#2a3142] text-white" : ""
                    }`}
                    onClick={() => openConnect(item)}
                  >
                    {connected ? "Configure" : "Connect"}
                  </Button>
                  {connected && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs gap-1"
                        onClick={() => handleTestSync(item.platform)}
                        title="Create Test Lead"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Test
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-rose-600 hover:bg-rose-50"
                        onClick={() => handleDisconnect(item.platform)}
                        title="Disconnect"
                      >
                        <Unplug className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Connect / Configure Dialog */}
      <Dialog
        open={Boolean(connectPlatform)}
        onOpenChange={(o) => !o && setConnectPlatform(null)}
      >
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>
              {connectPlatform ? PLATFORM_META[connectPlatform].title : "Connect"}
            </DialogTitle>
            <DialogDescription>
              Credentials are AES-256 encrypted and isolated to your Level 4 Department Head ID.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConnect} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Account Label</Label>
              <Input
                value={accountLabel}
                onChange={(e) => setAccountLabel(e.target.value)}
                placeholder="e.g. West Zone Sales Account"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Client / App ID</Label>
                <Input value={clientId} onChange={(e) => setClientId(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Client Secret</Label>
                <Input
                  type="password"
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="Encrypted at rest"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Page / Seller ID (Optional)</Label>
                <Input value={pageId} onChange={(e) => setPageId(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Page Name (Optional)</Label>
                <Input value={pageName} onChange={(e) => setPageName(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Access / Refresh Token (Optional)</Label>
              <Input
                type="password"
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="Paste OAuth / Page token"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setConnectPlatform(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-[#1e2330] text-white"
              >
                {saving ? "Saving..." : "Save & Connect"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
