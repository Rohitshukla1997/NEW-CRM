"use client";

import React, { useCallback, useEffect, useState } from "react";
import { MapPin, Pencil, Plus, Trash2, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Technician = {
  _id: string;
  name: string;
  mobile: string;
  email: string;
  location: string;
};

const EMPTY = { name: "", mobile: "", email: "", location: "" };

export default function PipelineTechniciansPage() {
  const [rows, setRows] = useState<Technician[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const safeJson = async (res: Response) => {
    const text = await res.text();
    if (!text) return {};
    try {
      return JSON.parse(text);
    } catch {
      return { error: text };
    }
  };

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/pipeline/technicians");
    const json = await safeJson(res);
    if (res.ok) setRows(json.data || []);
    else if (json.error) toast.error(json.error);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setForm(EMPTY);
    setOpen(true);
  };

  const openEdit = (r: Technician) => {
    setEditId(r._id);
    setForm({ name: r.name, mobile: r.mobile, email: r.email, location: r.location });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/pipeline/technicians", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editId ? { id: editId, ...form } : form),
    });
    const json = await safeJson(res);
    if (!res.ok) return toast.error(json.error || `Failed to save technician (${res.status})`);
    toast.success(editId ? "Technician updated" : "Technician added");
    setOpen(false);
    setForm(EMPTY);
    setEditId(null);
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/pipeline/technicians?id=${id}`, { method: "DELETE" });
    toast.success("Technician deleted");
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Technician Management</h1>
          <p className="text-xs text-slate-500">Create, edit, and manage field technicians for Leads & Pipeline.</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add Technician
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Name</th>
              <th className="py-2.5 px-3">Mobile</th>
              <th className="py-2.5 px-3">Email</th>
              <th className="py-2.5 px-3">Location</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">
                  No technicians yet. Click Add Technician to create one.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r._id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-medium text-slate-900 flex items-center gap-1.5">
                    <Wrench className="h-3.5 w-3.5 text-slate-400" /> {r.name}
                  </td>
                  <td className="py-2.5 px-3 font-mono">{r.mobile}</td>
                  <td className="py-2.5 px-3 text-slate-600">{r.email || "—"}</td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {r.location ? (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-slate-400" /> {r.location}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => openEdit(r)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" onClick={() => remove(r._id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editId ? "Edit Technician" : "Add Technician"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Name *</Label>
              <Input required placeholder="Technician Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Mobile *</Label>
              <Input required placeholder="Mobile Number" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Email</Label>
              <Input type="email" placeholder="Email Address" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Location</Label>
              <Input placeholder="City / Area / Branch" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">{editId ? "Update" : "Save"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
