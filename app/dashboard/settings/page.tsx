"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function SettingsPage() {
  const [workspaceName, setWorkspaceName] = useState("NovaCRM Enterprise");
  const [replyToEmail, setReplyToEmail] = useState("sales@novacrm.io");
  const [slaMinutes, setSlaMinutes] = useState("15");

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success("Workspace settings saved");
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Workspace Settings
        </h1>
        <p className="text-sm text-slate-500">
          Configure your CRM workspace preferences and SLA targets.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 sm:p-6 space-y-4"
      >
        <div className="space-y-1.5">
          <Label
            htmlFor="workspace-name"
            className="text-xs font-semibold text-slate-700"
          >
            Workspace Name
          </Label>
          <Input
            id="workspace-name"
            value={workspaceName}
            onChange={(e) => setWorkspaceName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label
            htmlFor="reply-email"
            className="text-xs font-semibold text-slate-700"
          >
            Default Reply-To Email
          </Label>
          <Input
            id="reply-email"
            type="email"
            value={replyToEmail}
            onChange={(e) => setReplyToEmail(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label
            htmlFor="sla-minutes"
            className="text-xs font-semibold text-slate-700"
          >
            Lead Response SLA (minutes)
          </Label>
          <Input
            id="sla-minutes"
            type="number"
            min={1}
            value={slaMinutes}
            onChange={(e) => setSlaMinutes(e.target.value)}
          />
        </div>

        <div className="pt-2">
          <Button
            type="submit"
            className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
          >
            Save Changes
          </Button>
        </div>
      </form>
    </div>
  );
}
