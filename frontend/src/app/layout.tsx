import type { Metadata, Viewport } from "next";
import { Figtree, JetBrains_Mono, Outfit, Syne } from "next/font/google";
import { AuthProvider } from "@/lib/auth";
import { CorridorProvider } from "@/lib/corridor";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const syne = Syne({
  variable: "--font-syne",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "PRANA-108 | Golden-Hour Trauma & Anti-Referral Dispatch",
  description:
    "Multi-modal crash detection, multilingual EN/HI/OR/TE DR-ABC field triage, offline 31-char SOS packetization, and capability-matched 108 ambulance dispatch across Odisha NH-16 and Hyderabad NH-65/ORR.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PRANA-108",
  },
};

export const viewport: Viewport = {
  themeColor: "#3A3F58",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${syne.variable} ${figtree.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="min-h-[100dvh] bg-[#C9D1CE] text-[#1B2321] flex flex-col">
        <CorridorProvider>
          <AuthProvider>{children}</AuthProvider>
        </CorridorProvider>
      </body>
    </html>
  );
}
