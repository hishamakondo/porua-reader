import type { Metadata, Viewport } from "next";
import {
  Hind_Siliguri,
  Noto_Sans_Bengali,
  Noto_Serif_Bengali,
  Plus_Jakarta_Sans,
} from "next/font/google";
import OfflineIndicator from "@/components/OfflineIndicator";
import "./globals.css";

const hindSiliguri = Hind_Siliguri({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-hind-siliguri",
  display: "swap",
});

const notoBengali = Noto_Sans_Bengali({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bengali",
  display: "swap",
});

const notoSerifBengali = Noto_Serif_Bengali({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bengali-serif",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "পড়ুয়া (Porua Reader)",
  description:
    "অফলাইন PDF ও EPUB বুক রিডার — বাংলা ও ইংরেজি ফন্ট, স্টোরেজ ফোল্ডার সিঙ্ক, পুরো বইয়ে অনুসন্ধান, বুকমার্ক, হাইলাইট ও স্টাডি নোট।",
  openGraph: {
    title: "পড়ুয়া (Porua Reader)",
    description:
      "অফলাইন PDF ও EPUB বুক রিডার — বাংলা ও ইংরেজি ফন্ট, স্টোরেজ ফোল্ডার সিঙ্ক, পুরো বইয়ে অনুসন্ধান, বুকমার্ক, হাইলাইট ও স্টাডি নোট।",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "পড়ুয়া",
  },
  icons: {
    icon: "/favicon.png",
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8FAFC" },
    { media: "(prefers-color-scheme: dark)", color: "#0F172A" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="bn" suppressHydrationWarning>
      <body
        className={`${hindSiliguri.variable} ${notoBengali.variable} ${notoSerifBengali.variable} ${plusJakarta.variable} bg-[#F8FAFC] text-[#0F172A] dark:bg-[#0F172A] dark:text-slate-100`}
      >
        {children}
        <OfflineIndicator />
      </body>
    </html>
  );
}
