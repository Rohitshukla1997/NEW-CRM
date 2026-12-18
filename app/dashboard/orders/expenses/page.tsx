"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus, Trash2, Wallet } from "lucide-react";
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
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { useDataTable } from "@/hooks/use-data-table";

interface ExpenseItem {
  _id: string;
  expenseType: string;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: "Pending" | "Partial" | "Paid";
  description: string;
  expenseDate: string;
  createdByName: string;
}

export default function BranchExpensesPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [expenseType, setExpenseType] = useState("");
  const [totalAmount, setTotalAmount] = useState("0");
  const [paidAmount, setPaidAmount] = useState("0");
  const [description, setDescription] = useState("");

  const { pagination, setPagination, sorting, setSorting, search, setSearch, apiParams } =
    useDataTable({ storageKey: "novacrm-inv-expenses-table", initialPageSize: 10 });

  const { data, isLoading } = useQuery<{
    data: ExpenseItem[];
    meta: { total: number };
    stats: { totalExpenseAmount: number; totalPaidAmount: number; totalPendingAmount: number };
  }>({
    queryKey: ["inv-expenses", apiParams],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
      });
      const res = await fetch(`/api/v1/inventory/expenses?${qs.toString()}`);
      if (!res.ok) throw new Error("Access restricted to L0–L4");
      return res.json();
    },
  });

  const rows = data?.data ?? [];
  const total = data?.meta?.total ?? 0;
  const stats = data?.stats ?? { totalExpenseAmount: 0, totalPaidAmount: 0, totalPendingAmount: 0 };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/inventory/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expenseType,
        totalAmount: Number(totalAmount) || 0,
        paidAmount: Number(paidAmount) || 0,
        description,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to create expense");
      return;
    }
    toast.success("Branch expense recorded");
    setOpen(false);
    setExpenseType("");
    setDescription("");
    await queryClient.invalidateQueries({ queryKey: ["inv-expenses"] });
  };

  const handlePay = async (item: ExpenseItem) => {
    const amt = prompt(`Enter payment amount (pending ₹${item.totalAmount - item.paidAmount}):`);
    if (!amt) return;
    const res = await fetch("/api/v1/inventory/expenses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item._id, amountPaid: Number(amt) }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Payment failed");
      return;
    }
    toast.success("Payment recorded");
    await queryClient.invalidateQueries({ queryKey: ["inv-expenses"] });
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete expense?")) return;
    await fetch(`/api/v1/inventory/expenses?id=${id}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: ["inv-expenses"] });
  };

  const columns = useMemo<ColumnDef<ExpenseItem>[]>(
    () => [
      {
        accessorKey: "expenseType",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Expense" />,
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-semibold">{row.original.expenseType}</p>
            <p className="text-xs text-slate-500">{row.original.description || "—"}</p>
          </div>
        ),
      },
      {
        accessorKey: "totalAmount",
        header: "Amount (Total / Paid)",
        cell: ({ row }) => (
          <span className="text-xs">
            ₹{row.original.totalAmount} (Paid: ₹{row.original.paidAmount})
          </span>
        ),
      },
      {
        accessorKey: "paymentStatus",
        header: "Status",
        cell: ({ row }) => <Badge variant="outline">{row.original.paymentStatus}</Badge>,
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) => (
          <div className="flex justify-center gap-1">
            {row.original.paymentStatus !== "Paid" && (
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handlePay(row.original)}>
                Pay
              </Button>
            )}
            <Button size="icon" variant="ghost" className="h-7 w-7 text-rose-600" onClick={() => handleDelete(row.original._id)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Wallet className="h-5 w-5 text-[#2874f0]" />
            Branch / OrgUnit Expenses (L0–L4)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Track branch expenses and Maker-Checker guarded payments.
          </p>
        </div>
        <Button size="sm" className="bg-[#1e2330] text-white gap-1.5" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Add Expense
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-slate-500">Total Expenses</p>
          <p className="text-xl font-bold mt-1">₹{stats.totalExpenseAmount}</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-emerald-600">Paid</p>
          <p className="text-xl font-bold mt-1">₹{stats.totalPaidAmount}</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-rose-600">Pending</p>
          <p className="text-xl font-bold mt-1">₹{stats.totalPendingAmount}</p>
        </div>
      </div>

      <div className="rounded-xl border bg-white p-4">
        <DataTable
          columns={columns}
          data={rows}
          pageCount={Math.max(1, Math.ceil(total / pagination.pageSize))}
          totalCount={total}
          pagination={pagination}
          onPaginationChange={setPagination}
          sorting={sorting}
          onSortingChange={setSorting}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search expense type or description..."
          isLoading={isLoading}
        />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Add Branch Expense</DialogTitle>
            <DialogDescription>Payment status is computed automatically.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Expense Type</Label>
              <Input value={expenseType} onChange={(e) => setExpenseType(e.target.value)} placeholder="e.g. Logistics, Rent" required />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Total Amount ₹</Label>
                <Input type="number" min={0} value={totalAmount} onChange={(e) => setTotalAmount(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Paid Amount ₹</Label>
                <Input type="number" min={0} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Save Expense</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
