import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { ServiceWorker } from "@/components/ServiceWorker";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Tickbox",
  description: "Pick a series. Take one photo a day. Tick it off.",
  applicationName: "Tickbox",
  appleWebApp: { capable: true, title: "Tickbox", statusBarStyle: "black-translucent" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full">
        <AuthProvider>
          <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">{children}</div>
        </AuthProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
