"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Radio, Repeat, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface TelemetryPing {
  _id: string;
  deviceId: string;
  imei: string;
  vehicleOrAsset: string;
  lat: number;
  lng: number;
  speedKmh: number;
  overspeedAlert: boolean;
  recordedAt: string;
}

interface SubscriptionItem {
  _id: string;
  customerName: string;
  planName: string;
  seatsOrDevices: number;
  mrrAmount: number;
  renewalDate: string;
  status: string;
}

export default function TelemetryAndSaasPage() {
  const queryClient = useQueryClient();
  const [deviceId, setDeviceId] = useState("AIS140-MH02");
  const [vehicle, setVehicle] = useState("Fleet Truck #8");
  const [speed, setSpeed] = useState("65");
  const [subCustomer, setSubCustomer] = useState("");
  const [subPlan, setSubPlan] = useState("Credence Tracker Pro");
  const [subMrr, setSubMrr] = useState("3500");

  const { data: telData } = useQuery({
    queryKey: ["telemetry-pings"],
    queryFn: async () => {
      const res = await fetch("/api/v1/telemetry");
      if (!res.ok) throw new Error("Failed to load telemetry");
      return (await res.json()) as { data: TelemetryPing[] };
    },
  });

  const { data: subData } = useQuery({
    queryKey: ["saas-subscriptions"],
    queryFn: async () => {
      const res = await fetch("/api/v1/subscriptions");
      if (!res.ok) throw new Error("Failed to load subscriptions");
      return (await res.json()) as { data: SubscriptionItem[] };
    },
  });

  const handleSendPing = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/telemetry", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        deviceId,
        imei: "867420051230001",
        vehicleOrAsset: vehicle,
        lat: 19.076,
        lng: 72.8777,
        speedKmh: Number(speed) || 0,
      }),
    });
    if (!res.ok) return;
    toast.success("Telemetry ping written to emp_telemetry");
    await queryClient.invalidateQueries({ queryKey: ["telemetry-pings"] });
  };

  const handleAddSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/subscriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: subCustomer,
        planName: subPlan,
        seatsOrDevices: 25,
        mrrAmount: Number(subMrr) || 0,
        renewalDate: "2027-12-31",
      }),
    });
    if (!res.ok) return;
    toast.success("SaaS/AMC subscription added");
    setSubCustomer("");
    await queryClient.invalidateQueries({ queryKey: ["saas-subscriptions"] });
  };

  const pings = telData?.data ?? [];
  const subs = subData?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Radio className="h-5 w-5 text-[#2874f0]" />
          GPS / IoT Telemetry &amp; SaaS Subscriptions
        </h1>
        <p className="text-sm text-slate-500">
          Time-series GPS/IoT pings stored in dedicated{" "}
          <span className="font-mono">emp_telemetry</span> DB + SaaS/AMC
          renewals.
        </p>
      </div>

      {/* Send Telemetry Ping */}
      <form
        onSubmit={handleSendPing}
        className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <Input
          value={deviceId}
          onChange={(e) => setDeviceId(e.target.value)}
          placeholder="Device ID"
          required
        />
        <Input
          value={vehicle}
          onChange={(e) => setVehicle(e.target.value)}
          placeholder="Vehicle / Asset"
          required
        />
        <Input
          type="number"
          min={0}
          value={speed}
          onChange={(e) => setSpeed(e.target.value)}
          placeholder="Speed km/h"
          required
        />
        <Button
          type="submit"
          className="bg-[#1e2330] text-white text-xs font-semibold"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Ingest GPS Ping
        </Button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Live Telemetry */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Live Telemetry Stream ({pings.length})
          </h2>
          <div className="space-y-2">
            {pings.map((p) => (
              <div
                key={p._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono text-slate-500 mr-1.5">
                      {p.deviceId}
                    </span>
                    {p.vehicleOrAsset}
                  </p>
                  <p className="font-mono text-slate-500">
                    {p.lat}, {p.lng} &middot; {p.speedKmh} km/h
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={
                    p.overspeedAlert
                      ? "bg-red-50 text-red-700 border-red-200"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }
                >
                  {p.overspeedAlert ? "OVERSPEED" : "NORMAL"}
                </Badge>
              </div>
            ))}
          </div>
        </div>

        {/* SaaS / AMC Subscriptions */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Repeat className="h-4 w-4 text-purple-600" />
            <h2 className="text-sm font-bold text-slate-900">
              SaaS &amp; AMC Subscriptions ({subs.length})
            </h2>
          </div>
          <form onSubmit={handleAddSubscription} className="grid grid-cols-3 gap-2">
            <Input
              value={subCustomer}
              onChange={(e) => setSubCustomer(e.target.value)}
              placeholder="Customer"
              required
            />
            <Input
              type="number"
              min={0}
              value={subMrr}
              onChange={(e) => setSubMrr(e.target.value)}
              placeholder="MRR"
              required
            />
            <Button
              type="submit"
              className="bg-[#1e2330] text-white text-xs font-semibold"
            >
              Add Plan
            </Button>
          </form>
          <div className="space-y-2">
            {subs.map((s) => (
              <div
                key={s._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    {s.customerName}
                  </p>
                  <p className="text-slate-500">
                    {s.planName} &middot; {s.seatsOrDevices} units &middot;
                    Renews {s.renewalDate}
                  </p>
                </div>
                <div className="text-right font-mono">
                  <p className="font-bold text-slate-900">
                    ${s.mrrAmount.toLocaleString("en-US")}/mo
                  </p>
                  <Badge variant="outline" className="text-[10px]">
                    {s.status}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
