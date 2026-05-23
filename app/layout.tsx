import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Postman Ops",
  description: "Private campaign cockpit for shared-postcard operations"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
