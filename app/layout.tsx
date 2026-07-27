import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const forwardedHost =
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "";
  const candidateHost = forwardedHost.split(",")[0].trim().toLowerCase();
  const safeHost = /^[a-z0-9.-]+(?::\d{1,5})?$/.test(candidateHost)
    ? candidateHost
    : "tendtally.com";
  const forwardedProtocol = requestHeaders.get("x-forwarded-proto");
  const protocol =
    forwardedProtocol === "http" || forwardedProtocol === "https"
      ? forwardedProtocol
      : safeHost.startsWith("127.0.0.1") || safeHost.startsWith("localhost")
        ? "http"
        : "https";

  return {
    metadataBase: new URL(`${protocol}://${safeHost}`),
    title: {
      default: "TendTally",
      template: "%s · TendTally",
    },
    description:
      "A private family ledger for the time, miles, expenses, and shared effort behind care.",
    applicationName: "TendTally",
    manifest: "/manifest.webmanifest",
    icons: {
      icon: "/favicon.svg",
      shortcut: "/favicon.svg",
      apple: "/favicon.svg",
    },
    openGraph: {
      type: "website",
      siteName: "TendTally",
      title: "TendTally — Care work, clearly accounted for",
      description:
        "A private family ledger for the time, miles, expenses, and shared effort behind care.",
      images: ["/og.png"],
    },
    twitter: {
      card: "summary_large_image",
      title: "TendTally — Care work, clearly accounted for",
      description:
        "A private family ledger for the time, miles, expenses, and shared effort behind care.",
      images: ["/og.png"],
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "TendTally",
    },
    formatDetection: {
      telephone: false,
    },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#173a32",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
