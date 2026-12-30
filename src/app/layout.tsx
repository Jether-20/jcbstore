import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Header } from "@/components/Header";
import { ReferralTracker } from "@/components/ReferralTracker";
import { Toaster } from "@/components/ui/sonner";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  // Only links and codes use it: not worth loading ahead of the images on every page (TS-10).
  preload: false,
});

export const metadata: Metadata = {
  title: { default: "JCBSTORE", template: "%s · JCBSTORE" },
  description: "JCBSTORE — an e-commerce demo with a transparent, single-tier affiliate program.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <Header />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">{children}</main>
        <footer className="border-t py-8 text-center text-sm text-muted-foreground">
          <p>JCBSTORE · Portfolio demo — no real payments are processed.</p>
        </footer>
        <Toaster />
        <Suspense fallback={null}>
          <ReferralTracker />
        </Suspense>
      </body>
    </html>
  );
}
