"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Package, ShoppingCart, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface ProductItem {
  _id: string;
  sku: string;
  name: string;
  category: string;
  unitPrice: number;
  gstRate: number;
  stockQty: number;
  warehouse: string;
}

interface OrderItem {
  _id: string;
  orderNumber: string;
  source: string;
  customerName: string;
  sku: string;
  qty: number;
  totalAmount: number;
  fulfillmentStatus: string;
}

export default function OrdersAndInventoryPage() {
  const queryClient = useQueryClient();
  const [customerName, setCustomerName] = useState("");
  const [source, setSource] = useState("MANUAL");
  const [sku, setSku] = useState("AIS-140-PRO");
  const [qty, setQty] = useState("1");

  const { data: catalogData } = useQuery({
    queryKey: ["catalog-products"],
    queryFn: async () => {
      const res = await fetch("/api/v1/catalog");
      if (!res.ok) throw new Error("Failed to load catalog");
      return (await res.json()) as { data: ProductItem[] };
    },
  });

  const { data: ordersData } = useQuery({
    queryKey: ["sales-orders"],
    queryFn: async () => {
      const res = await fetch("/api/v1/orders");
      if (!res.ok) throw new Error("Failed to load orders");
      return (await res.json()) as { data: OrderItem[] };
    },
  });

  const products = catalogData?.data ?? [];
  const orders = ordersData?.data ?? [];

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    const selectedProduct = products.find((p) => p.sku === sku);
    const numQty = Math.max(1, Number(qty) || 1);
    const totalAmount = (selectedProduct?.unitPrice ?? 4500) * numQty;

    const res = await fetch("/api/v1/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source,
        customerName,
        sku,
        qty: numQty,
        totalAmount,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to create order");
      return;
    }
    toast.success("Order created & stock reserved");
    setCustomerName("");
    setQty("1");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["sales-orders"] }),
      queryClient.invalidateQueries({ queryKey: ["catalog-products"] }),
    ]);
  };

  const handleRestock = async (id: string) => {
    const res = await fetch("/api/v1/catalog", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, deltaQty: 10 }),
    });
    if (!res.ok) return;
    toast.success("Added +10 stock");
    await queryClient.invalidateQueries({ queryKey: ["catalog-products"] });
  };

  const handleCompleteOrder = async (id: string) => {
    const res = await fetch("/api/v1/orders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, fulfillmentStatus: "COMPLETED" }),
    });
    if (!res.ok) return;
    toast.success("Order marked COMPLETED");
    await queryClient.invalidateQueries({ queryKey: ["sales-orders"] });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <ShoppingCart className="h-5 w-5 text-[#2874f0]" />
          Orders, Marketplaces &amp; Inventory
        </h1>
        <p className="text-sm text-slate-500">
          Canonical OMS across Amazon, Flipkart, Shopify, Social &amp; Manual
          orders with real-time SKU stock reservation.
        </p>
      </div>

      {/* Create Order */}
      <form
        onSubmit={handleCreateOrder}
        className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
      >
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Customer</Label>
          <Input
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="e.g. Skyline Fleet"
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Channel</Label>
          <Select value={source} onValueChange={(v) => v && setSource(v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["MANUAL", "DIRECT", "AMAZON", "FLIPKART", "SHOPIFY", "SOCIAL"].map(
                (s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                )
              )}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">SKU</Label>
          <Select value={sku} onValueChange={(v) => v && setSku(v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {products.map((p) => (
                <SelectItem key={p._id} value={p.sku}>
                  {p.sku} (Stock: {p.stockQty})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Qty</Label>
          <Input
            type="number"
            min={1}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            required
          />
        </div>
        <Button
          type="submit"
          className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Place Order
        </Button>
      </form>

      {/* Catalog & Inventory */}
      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-[#2874f0]" />
          <h2 className="text-sm font-bold text-slate-900">
            Product Catalog &amp; Warehouse Stock ({products.length})
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {products.map((p) => (
            <div
              key={p._id}
              className="rounded-lg border border-slate-200/80 p-3 space-y-1 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-slate-500">
                  {p.sku}
                </span>
                <Badge variant="outline">{p.category}</Badge>
              </div>
              <p className="text-sm font-semibold text-slate-900">{p.name}</p>
              <div className="flex items-center justify-between pt-1 font-mono">
                <span>${p.unitPrice.toLocaleString("en-US")}</span>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-emerald-700">
                    Stock: {p.stockQty}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleRestock(p._id)}
                    className="h-6 px-2 text-[11px]"
                  >
                    +10
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Orders List */}
      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Recent Omnichannel Orders ({orders.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 font-semibold">Order #</th>
                <th className="py-2 font-semibold">Channel</th>
                <th className="py-2 font-semibold">Customer</th>
                <th className="py-2 font-semibold">SKU &times; Qty</th>
                <th className="py-2 font-semibold">Status</th>
                <th className="py-2 font-semibold text-right">Amount</th>
                <th className="py-2 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.map((o) => (
                <tr key={o._id}>
                  <td className="py-2 font-mono font-bold text-slate-800">
                    {o.orderNumber}
                  </td>
                  <td className="py-2">
                    <Badge variant="outline" className="text-[11px]">
                      {o.source}
                    </Badge>
                  </td>
                  <td className="py-2 font-semibold text-slate-900">
                    {o.customerName}
                  </td>
                  <td className="py-2 font-mono text-slate-600">
                    {o.sku} &times; {o.qty}
                  </td>
                  <td className="py-2">
                    <Badge variant="secondary" className="text-[11px]">
                      {o.fulfillmentStatus}
                    </Badge>
                  </td>
                  <td className="py-2 font-mono text-right font-bold text-slate-900">
                    ${o.totalAmount.toLocaleString("en-US")}
                  </td>
                  <td className="py-2 text-right">
                    {o.fulfillmentStatus !== "COMPLETED" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleCompleteOrder(o._id)}
                        className="h-7 text-xs"
                      >
                        Complete
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
