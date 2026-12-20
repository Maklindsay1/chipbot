import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ThemeProvider, THEME_SCRIPT } from "@/components/Theme";
import { ServiceWorker } from "@/components/InstallButton";

export const metadata: Metadata = {
  title: "ChipBot — bots with their own computer",
  description:
    "ChipBot gives every bot a name, a job and a sandboxed Linux computer with a browser, files and a terminal. Free and open source.",
  applicationName: "ChipBot",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "ChipBot", statusBarStyle: "black-translucent" },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icon-192.png", sizes: "192x192" }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#131211" },
    { media: "(prefers-color-scheme: light)", color: "#faf9f7" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
