import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import Footer from "@/components/Footer";

const vazirmatn = localFont({
  src: "../../public/fonts/vazirmatn-variable.woff2",
  display: "swap",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "ماوِلا فراتر از زیبایی",
  description: "فروشگاه اینترنتی ماولا",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fa" dir="rtl">
      <body className={vazirmatn.className}>
        {children}
        <Footer />
      </body>
    </html>
  );
}
