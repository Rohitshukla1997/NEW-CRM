import type { Metadata } from "next";
import { Inter, Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { TanstackProvider } from "@/components/providers/tanstack-provider";
import { WheelScrollLockProvider } from "@/components/providers/wheel-scroll-lock-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";

const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "NovaCRM — Modern Sales & Customer Workspace",
  description:
    "Next.js CRM dashboard with dark-navy sidebar, server-side DataTable, and Shadcn UI.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${geistSans.variable} ${geistMono.variable} h-dvh overflow-hidden antialiased`}
    >
      <body className="h-dvh overflow-hidden antialiased font-sans">
        <TanstackProvider>
          <TooltipProvider>
            <WheelScrollLockProvider>
              {children}
              <Toaster richColors position="top-right" />
            </WheelScrollLockProvider>
          </TooltipProvider>
        </TanstackProvider>
      </body>
    </html>
  );
}
