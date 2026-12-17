import type { Metadata, Viewport } from "next";
import { Montserrat } from "next/font/google";
import "./globals.css";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ServiceWorkerRegister } from "./components/ServiceWorkerRegister";

const montserrat = Montserrat({
  subsets: ["latin"],
  weight: ["700"],
  variable: "--font-montserrat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Applet Engine",
  description: "Applet Engine - 2D game builder",
};

// viewport-fit=cover — membenarkan content extends masuk ke safe area (notch/camera).
// Ini penting untuk "Fill" mode runtime preview yang akan benar-benar fill penuh
// skrin mobile sehingga ke bawah camera notch. Tanpa ini, iOS Safari akan reserve
// space untuk notch dan menyebabkan black bar di kiri/kanan.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={montserrat.variable}>
      <body suppressHydrationWarning>
        {/* GLOBAL ERROR BOUNDARY — tangkap ANY React render/lifecycle crash.
            Sebelum ni, satu error dalam render akan unmount entire tree → blank screen.
            Sekarang: error ditangkap, tunjuk crash screen dengan stack trace + reset button. */}
        <ServiceWorkerRegister />
        <ErrorBoundary>{children}</ErrorBoundary>
      </body>
    </html>
  );
}
