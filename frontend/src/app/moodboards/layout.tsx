import type { Metadata } from "next";
import {
  Figtree,
  Fraunces,
  Outfit,
  Plus_Jakarta_Sans,
  Syne,
} from "next/font/google";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta-mb",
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

export const metadata: Metadata = {
  title: "PRANA-108 | Architectural Mood Boards (Cartography · Editorial · Twilight)",
  description:
    "Three distinct mid-tone pastel spatial architectures for PRANA-108 NH-16 Emergency Care.",
};

export default function MoodboardsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div
      className={`${outfit.variable} ${fraunces.variable} ${jakarta.variable} ${syne.variable} ${figtree.variable} min-h-[100dvh]`}
    >
      {children}
    </div>
  );
}
