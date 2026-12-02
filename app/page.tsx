"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { toast } from "sonner";
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ArrowRight,
  Sparkles,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) {
      toast.error("Please enter both your email and password.");
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch("/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          rememberMe,
        }),
      });

      const data = (await res.json()) as {
        user?: { name: string; roleTitle: string };
        error?: string;
      };

      if (!res.ok || !data.user) {
        toast.error(data.error ?? "Invalid email or password");
        return;
      }

      toast.success(`Signed in as ${data.user.name}`, {
        description: `${data.user.roleTitle} — loading workspace...`,
      });
      router.push("/dashboard");
    } catch {
      toast.error("Unable to reach authentication server");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[44%] bg-[#1e2330] text-white p-10 flex-col justify-between relative overflow-hidden border-r border-[#2a3142]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-28 h-80 w-80 rounded-full bg-[#2874f0]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-24 h-80 w-80 rounded-full bg-emerald-500/10 blur-3xl"
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="h-[30px] w-[30px] rounded-lg bg-[#2874f0] flex items-center justify-center shadow-sm">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <span className="text-lg font-semibold tracking-tight">NovaCRM</span>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="relative z-10 space-y-6 max-w-md"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-800/70 px-3 py-1 text-xs font-medium text-slate-300">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            Multi-Role Enterprise Operating System
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white leading-tight">
            Unified ERP, CRM, HRMS &amp; Executive Intelligence.
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Role-scoped access from Super Admin and CEO down through C-Suite,
            Department Heads, Managers, and Field Staff.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2">
            {[
              { label: "Departments", value: "12" },
              { label: "Modules", value: "24" },
              { label: "Auth", value: "MongoDB" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-slate-800 bg-[#252b3b]/80 p-3.5"
              >
                <p className="text-xs text-slate-400">{stat.label}</p>
                <p className="mt-1 font-mono text-base font-bold text-white">
                  {stat.value}
                </p>
              </div>
            ))}
          </div>
        </motion.div>

        <p className="relative z-10 text-xs text-slate-500">
          NovaCRM Enterprise &middot; emp_core + emp_telemetry
        </p>
      </div>

      {/* Right Sign-In Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="w-full max-w-md space-y-5"
        >
          <div className="flex lg:hidden items-center justify-center gap-2.5">
            <div className="h-[30px] w-[30px] rounded-lg bg-[#1e2330] flex items-center justify-center">
              <Sparkles className="h-4 w-4 text-white" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900">
              NovaCRM
            </span>
          </div>

          <Card className="bg-white border-slate-200/80 shadow-2xs rounded-xl">
            <CardHeader className="space-y-1 pb-4">
              <CardTitle className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Sign in to your workspace
              </CardTitle>
              <CardDescription className="text-sm text-slate-500">
                Authenticate with your role or department staff credentials.
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="email"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Work Email or Username
                  </Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input
                      id="email"
                      name="email"
                      type="text"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="next"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@novacrm.io or superadmin"
                      className="pl-9 h-10 bg-white border-slate-200"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label
                      htmlFor="password"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Password
                    </Label>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      enterKeyHint="done"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="pl-9 pr-10 h-10 bg-white border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      aria-pressed={showPassword}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Checkbox
                    id="remember"
                    checked={rememberMe}
                    onCheckedChange={(checked) =>
                      setRememberMe(checked === true)
                    }
                  />
                  <Label
                    htmlFor="remember"
                    className="text-xs font-medium text-slate-600 cursor-pointer"
                  >
                    Keep me signed in
                  </Label>
                </div>

                <Button
                  type="submit"
                  disabled={isLoading}
                  className="w-full h-10 bg-[#1e2330] hover:bg-[#2a3142] text-white font-semibold rounded-lg transition-colors"
                >
                  {isLoading ? (
                    "Signing in..."
                  ) : (
                    <span className="inline-flex items-center gap-2">
                      Sign In
                      <ArrowRight className="h-4 w-4" />
                    </span>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
