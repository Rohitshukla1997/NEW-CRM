"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Barcode, CreditCard, RotateCcw, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type StockItem = { _id: string; sku: string; name: string; barcode: string; qty: number; valuationRate: number };
type PosOrder = { _id: string; receiptNo: string; customerName: string; grandTotal: number; isReturn: boolean; syncedToStock: boolean; syncedToGl: boolean; payments: { mode: string; amount: number }[] };

export default function ErpPosPage() {
  const [items, setItems] = useState<StockItem[]>([]);
  const [orders, setOrders] = useState<PosOrder[]>([]);
  const [barcodeInput, setBarcodeInput] = useState("");
  const [customerName, setCustomerName] = useState("Walk-in Customer");
  const [isReturn, setIsReturn] = useState(false);
  const [cart, setCart] = useState<{ sku: string; name: string; qty: number; rate: number }[]>([]);
  const [cashAmount, setCashAmount] = useState(0);
  const [upiAmount, setUpiAmount] = useState(0);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/erp/pos");
    const json = await res.json();
    if (res.ok) {
      setItems(json.items || []);
      setOrders(json.orders || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addToCart = (item: StockItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.sku === item.sku);
      if (existing) return prev.map((c) => (c.sku === item.sku ? { ...c, qty: c.qty + 1 } : c));
      return [...prev, { sku: item.sku, name: item.name, qty: 1, rate: item.valuationRate }];
    });
  };

  const handleBarcodeScan = (e: React.FormEvent) => {
    e.preventDefault();
    const match = items.find((i) => i.barcode === barcodeInput.trim() || i.sku.toLowerCase() === barcodeInput.trim().toLowerCase());
    if (!match) return toast.error("Item not found for barcode/SKU");
    addToCart(match);
    setBarcodeInput("");
  };

  const subtotal = cart.reduce((s, c) => s + c.qty * c.rate, 0);
  const tax = Math.round(subtotal * 0.18);
  const grandTotal = subtotal + tax;

  const checkout = async () => {
    if (cart.length === 0) return toast.error("Cart is empty");
    const payments = [];
    if (cashAmount > 0) payments.push({ mode: "CASH", amount: cashAmount });
    if (upiAmount > 0) payments.push({ mode: "UPI / CARD", amount: upiAmount });
    if (payments.length === 0) payments.push({ mode: "CASH", amount: grandTotal });

    const res = await fetch("/api/v1/erp/pos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName,
        items: cart.map((c) => ({ ...c, total: c.qty * c.rate })),
        subtotal,
        tax,
        grandTotal,
        payments,
        isReturn,
      }),
    });
    const json = await res.json();
    if (res.ok) {
      toast.success(`POS ${json.data.receiptNo} posted & synced to Stock + GL`);
      setCart([]);
      setCashAmount(0);
      setUpiAmount(0);
      load();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Point of Sale (POS)</h1>
          <p className="text-xs text-slate-500">
            Retail checkout with barcode lookup, returns, split payments, and real-time Stock & Accounting GL sync.
          </p>
        </div>
        <button
          onClick={() => setIsReturn(!isReturn)}
          className={`px-3 py-1.5 rounded-md text-xs font-medium border ${isReturn ? "bg-red-50 text-red-700 border-red-200" : "bg-white text-slate-700 border-slate-200"}`}
        >
          <RotateCcw className="h-3.5 w-3.5 inline mr-1" /> {isReturn ? "Return Mode Active" : "Switch to Return Mode"}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Item Catalog & Barcode */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <form onSubmit={handleBarcodeScan} className="flex gap-2">
            <div className="relative flex-1">
              <Barcode className="h-4 w-4 text-slate-400 absolute left-2.5 top-2.5" />
              <Input value={barcodeInput} onChange={(e) => setBarcodeInput(e.target.value)} placeholder="Scan barcode or enter SKU..." className="pl-8 text-xs" />
            </div>
            <Button type="submit" size="sm">Add</Button>
          </form>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {items.map((item) => (
              <button
                key={item._id}
                onClick={() => addToCart(item)}
                className="p-3 border border-slate-200 rounded-lg text-left hover:bg-slate-50 transition"
              >
                <div className="text-[10px] font-mono text-slate-400">{item.sku}</div>
                <div className="text-xs font-semibold text-slate-900 truncate">{item.name}</div>
                <div className="flex justify-between items-center mt-1.5 text-xs">
                  <span className="font-bold text-slate-900">₹{item.valuationRate.toLocaleString()}</span>
                  <span className="text-[10px] text-slate-500">Stock: {item.qty}</span>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Cart & Split Payment */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="font-semibold text-sm text-slate-900 flex items-center gap-1.5">
            <ShoppingBag className="h-4 w-4" /> Checkout Cart
          </div>
          <Input placeholder="Customer Name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
          <div className="space-y-1.5 max-h-48 overflow-y-auto border-y py-2">
            {cart.length === 0 ? (
              <div className="text-center text-slate-400 py-4">Click an item or scan barcode</div>
            ) : (
              cart.map((c) => (
                <div key={c.sku} className="flex justify-between items-center">
                  <span>{c.name} × {c.qty}</span>
                  <span className="font-semibold">₹{(c.qty * c.rate).toLocaleString()}</span>
                </div>
              ))
            )}
          </div>
          <div className="space-y-1">
            <div className="flex justify-between"><span>Subtotal</span><span>₹{subtotal.toLocaleString()}</span></div>
            <div className="flex justify-between"><span>GST (18%)</span><span>₹{tax.toLocaleString()}</span></div>
            <div className="flex justify-between text-sm font-bold text-slate-900"><span>Grand Total</span><span>₹{grandTotal.toLocaleString()}</span></div>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Input type="number" placeholder="Cash ₹" value={cashAmount || ""} onChange={(e) => setCashAmount(Number(e.target.value))} />
            <Input type="number" placeholder="UPI / Card ₹" value={upiAmount || ""} onChange={(e) => setUpiAmount(Number(e.target.value))} />
          </div>
          <Button onClick={checkout} className="w-full" size="sm">
            <CreditCard className="h-3.5 w-3.5 mr-1.5" /> Complete & Sync to Stock + GL
          </Button>
        </div>
      </div>

      {/* Recent POS Receipts */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 text-xs">
        <div className="font-semibold text-sm text-slate-900 mb-2">Recent POS Receipts ({orders.length})</div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {orders.slice(0, 6).map((o) => (
            <div key={o._id} className="p-2.5 border rounded-lg flex justify-between">
              <div>
                <div className="font-mono font-semibold">{o.receiptNo} {o.isReturn ? "(RETURN)" : ""}</div>
                <div className="text-slate-500">{o.customerName}</div>
              </div>
              <div className="text-right">
                <div className="font-bold">₹{o.grandTotal.toLocaleString()}</div>
                <div className="text-[10px] text-emerald-600">Stock & GL Synced</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
