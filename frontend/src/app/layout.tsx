import "./globals.css";
import type { ReactNode } from "react";
import { AuthProvider } from "../lib/auth";
import { HeaderNav } from "../components/HeaderNav";

export const metadata = {
  title: "Support Ticket & SLA Tracker",
  description: "Business-hours SLA tracking for support tickets",
};

export default function RootLayout({ children }: { children: ReactNode }): JSX.Element {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <HeaderNav />
          <div className="container">{children}</div>
        </AuthProvider>
      </body>
    </html>
  );
}
