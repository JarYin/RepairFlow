import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "RepairFlow",
  description: "ระบบบริหารงานซ่อมสำหรับร้านซ่อมอุปกรณ์อิเล็กทรอนิกส์",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Renders every page per request, so each gets the nonce from src/proxy.ts.
  await connection();
  return (
    <html
      lang="th"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
