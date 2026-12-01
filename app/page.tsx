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
  const [email, setEmail] = useState("admin@novacrm.io");
  const [password, setPassword] = useState("demo1234");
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
    await new Promise((resolve) => setTimeout(resolve, 450));

    try {
      const displayName =
        email
          .split("@")[0]
          .replace(/[._-]+/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase()) || "Admin User";

      localStorage.setItem(
        "crm_auth_user",
        JSON.stringify({
          name: displayName,
          email: email.trim(),
          role: "Sales Director",
          rememberMe,
        })
      );
    } catch {
      // Ignore storage errors in restricted environments
    }

    toast.success("Signed in successfully", {
      description: "Redirecting to your CRM dashboard...",
    });
    router.push("/dashboard");
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[46%] bg-[#1e2330] text-white p-10 flex-col justify-between relative overflow-hidden border-r border-[#2a3142]">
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
            Enterprise Revenue Workspace
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-white leading-tight">
            Close deals faster with unified pipeline intelligence.
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Manage leads, contacts, deals, and revenue analytics from one
            streamlined command center built for high-velocity sales teams.
          </p>

          <div className="grid grid-cols-3 gap-3 pt-2">
            {[
              { label: "Active Deals", value: "\$1.42M" },
              { label: "Win Rate", value: "34.8%" },
              { label: "Response SLA", value: "< 12m" },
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
          NovaCRM Workspace &middot; Next.js + Shadcn UI Template
        </p>
      </div>

      {/* Right Sign-In Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="w-full max-w-md space-y-6"
        >
          {/* Mobile Brand Header */}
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
                Sign in to your account
              </CardTitle>
              <CardDescription className="text-sm text-slate-500">
                Enter your credentials to access the CRM dashboard.
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="email"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Work Email
                  </Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      spellCheck={false}
                      enterKeyHint="next"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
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
                    <button
                      type="button"
                      onClick={() =>
                        toast.info("Password reset", {
                          description:
                            "Demo mode is active — use any email and password to sign in.",
                        })
                      }
                      className="text-xs font-medium text-[#2874f0] hover:underline"
                    >
                      Forgot password?
                    </button>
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

                <div className="flex items-center justify-between pt-1">
                  <div className="flex items-center gap-2">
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

              <div className="mt-5 rounded-lg border border-slate-200/80 bg-slate-50 p-3 text-xs text-slate-600 flex items-center justify-between gap-2">
                <span>
                  Demo access:{" "}
                  <span className="font-mono font-medium text-slate-800">
                    admin@novacrm.io
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setEmail("admin@novacrm.io");
                    setPassword("demo1234");
                    toast.success("Demo credentials filled");
                  }}
                  className="font-semibold text-[#2874f0] hover:underline shrink-0"
                >
                  Autofill
                </button>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
