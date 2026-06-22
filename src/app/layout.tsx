import type { Metadata } from "next";
import { CrmShell } from "@/components/crm-shell";
import { AuthProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "盈川 CRM | 信贷销售管理系统",
  description: "信贷销售客户关系管理系统",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col"><AuthProvider><CrmShell>{children}</CrmShell></AuthProvider></body>
    </html>
  );
}
