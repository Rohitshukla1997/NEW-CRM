"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Copy, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTooltip } from "@/components/ui/icon-tooltip";

/**
 * Masked password with reveal/copy. Fetches the plaintext on demand from
 * `revealUrl` (expects `{ data: { password: string | null } }`).
 */
export function PasswordRevealCell({
  revealUrl,
  hasStoredPassword,
}: {
  revealUrl: string;
  hasStoredPassword: boolean;
}) {
  const [revealed, setRevealed] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const toggle = async () => {
    if (revealed !== null) {
      setRevealed(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(revealUrl);
      const payload = (await res.json()) as {
        data?: { password: string | null };
        error?: string;
        reason?: string;
      };
      if (!res.ok) {
        toast.error(payload.reason ?? payload.error ?? "Failed to load password");
        return;
      }
      if (!payload.data?.password) {
        toast.error("No stored password. Set a new one via Edit.");
        return;
      }
      setRevealed(payload.data.password);
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    if (!revealed) return;
    await navigator.clipboard.writeText(revealed);
    toast.success("Password copied");
  };

  if (!hasStoredPassword) {
    return (
      <span
        className="text-xs text-slate-400"
        title="Created before password storage was enabled. Set a new password via Edit to make it viewable."
      >
        Not stored, reset via Edit
      </span>
    );
  }

  return (
    <div className="flex items-center justify-center gap-1">
      <span
        className="w-28 shrink-0 truncate text-center font-mono text-xs text-slate-700"
        title={revealed ?? undefined}
      >
        {revealed ?? "••••••••"}
      </span>
      <IconTooltip label={revealed ? "Hide password" : "Show password"}>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          onClick={toggle}
          disabled={loading}
          aria-label={revealed ? "Hide password" : "Show password"}
          className="h-7 w-7"
        >
          {revealed ? (
            <EyeOff className="h-3.5 w-3.5 text-slate-600" />
          ) : (
            <Eye className="h-3.5 w-3.5 text-slate-600" />
          )}
        </Button>
      </IconTooltip>
      {revealed ? (
        <IconTooltip label="Copy password">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={copy}
            aria-label="Copy password"
            className="h-7 w-7"
          >
            <Copy className="h-3.5 w-3.5 text-slate-600" />
          </Button>
        </IconTooltip>
      ) : (
        // Reserve the copy button's space so the column width stays the same.
        <span aria-hidden className="h-7 w-7 shrink-0" />
      )}
    </div>
  );
}
