import type { Metadata, Viewport } from "next";
import { Bitter, Instrument_Sans, Source_Code_Pro } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const bitter = Bitter({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-bitter",
  display: "swap",
});

const instrumentSans = Instrument_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-instrument-sans",
  display: "swap",
});

const sourceCodePro = Source_Code_Pro({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-source-code-pro",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "My Closet Lab",
    template: "%s — My Closet Lab",
  },
  description:
    "Personal AI-assisted wardrobe management and outfit recommendation PWA.",
  applicationName: "My Closet Lab",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "My Closet Lab",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFF8F3" },
    { media: "(prefers-color-scheme: dark)", color: "#191209" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${bitter.variable} ${instrumentSans.variable} ${sourceCodePro.variable}`}
    >
      <body className="min-h-dvh bg-background text-on-background font-sans antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
