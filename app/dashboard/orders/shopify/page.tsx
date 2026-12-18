"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, Copy, RefreshCw, ShoppingCart, Unplug } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ShopifyIntegrationPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [storeDomain, setStoreDomain] = useState("");
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [saving, setSaving] = useState(false);

  const { data, isLoading, error } = useQuery<{
    data: {
      storeDomain: string;
      clientId: string;
      status: "CONNECTED" | "DISCONNECTED";
      webhookUrl: string;
      syncedOrdersCount: number;
    };
  }>({
    queryKey: ["inv-shopify"],
    queryFn: async () => {
      const res = await fetch("/api/v1/inventory/shopify");
      if (res.status === 403) throw new Error("FORBIDDEN_L3_L4");
      if (!res.ok) throw new Error("Failed to load Shopify config");
      return res.json();
    },
    retry: false,
  });

  useEffect(() => {
    if (error instanceof Error && error.message === "FORBIDDEN_L3_L4") {
      toast.error("Shopify Integration is restricted to L3–L4 only");
      router.replace("/dashboard/orders");
    }
  }, [error, router]);

  useEffect(() => {
    if (data?.data) {
      setStoreDomain(data.data.storeDomain);
      setClientId(data.data.clientId);
    }
  }, [data]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/v1/inventory/shopify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeDomain, clientId, clientSecret }),
      });
      if (!res.ok) {
        toast.error("Failed to save Shopify credentials");
        return;
      }
      toast.success("Shopify integration connected");
      setClientSecret("");
      await queryClient.invalidateQueries({ queryKey: ["inv-shopify"] });
    } finally {
      setSaving(false);
    }
  };

  const handleTestSync = async () => {
    const res = await fetch("/api/v1/inventory/shopify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "test_sync" }),
    });
    if (!res.ok) return;
    toast.success("Synced sample Shopify order");
    await queryClient.invalidateQueries({ queryKey: ["inv-shopify"] });
  };

  const handleDisconnect = async () => {
    await fetch("/api/v1/inventory/shopify", { method: "DELETE" });
    toast.success("Shopify disconnected");
    await queryClient.invalidateQueries({ queryKey: ["inv-shopify"] });
  };

  const cfg = data?.data;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-[#2874f0]" />
            Shopify Integration (L3–L4)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Isolated per C-Suite / Department Head with encrypted credentials and webhook URL.
          </p>
        </div>
        {cfg && (
          <Badge variant="outline" className={cfg.status === "CONNECTED" ? "bg-emerald-50 text-emerald-700" : ""}>
            {cfg.status === "CONNECTED" ? <CheckCircle2 className="h-3 w-3 mr-1" /> : null}
            {cfg.status} ({cfg.syncedOrdersCount} synced)
          </Badge>
        )}
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Loading...</p>
      ) : (
        <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 max-w-xl">
          <div className="space-y-1.5">
            <Label>Shopify Store Domain</Label>
            <Input
              value={storeDomain}
              onChange={(e) => setStoreDomain(e.target.value)}
              placeholder="my-store.myshopify.com"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Client ID</Label>
              <Input value={clientId} onChange={(e) => setClientId(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Client Secret (AES-256 Encrypted)</Label>
              <Input type="password" value={clientSecret} onChange={(e) => setClientSecret(e.target.value)} placeholder="••••••••" />
            </div>
          </div>
          {cfg?.webhookUrl && (
            <div className="space-y-1.5">
              <Label className="text-xs">Multi-Tenant Webhook URL</Label>
              <div className="flex gap-2">
                <Input readOnly value={`${typeof window !== "undefined" ? window.location.origin : ""}${cfg.webhookUrl}`} className="font-mono text-xs" />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}${cfg.webhookUrl}`);
                    toast.success("Copied webhook URL");
                  }}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
          <div className="flex items-center gap-2 pt-2">
            <Button type="submit" disabled={saving} className="bg-[#1e2330] text-white">
              {saving ? "Saving..." : "Save & Connect"}
            </Button>
            {cfg?.status === "CONNECTED" && (
              <>
                <Button type="button" variant="outline" onClick={handleTestSync} className="gap-1">
                  <RefreshCw className="h-3.5 w-3.5" /> Test Sync
                </Button>
                <Button type="button" variant="ghost" onClick={handleDisconnect} className="text-rose-600 gap-1">
                  <Unplug className="h-3.5 w-3.5" /> Disconnect
                </Button>
              </>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
