import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import MemberStatus from "./MemberStatus";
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
  title: "circle-manager",
  description: "サークル会員向けのイベント・シフト管理アプリ",
};

// すべてのページに共通の骨組み（ヘッダー付き）。
// ヘッダーにはアプリ名と各ページへのリンク（ナビゲーション）、
// そしてログイン状態（MemberStatus）を表示する。
// 各ページの本体は {children} の部分に入る。
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ja"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <header className="border-b">
          <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 p-4">
            <Link href="/" className="text-lg font-bold">
              サークル管理システム
            </Link>
            <nav className="flex flex-wrap gap-3 text-sm">
              <Link href="/" className="text-blue-600 underline">
                イベント一覧
              </Link>
              <Link href="/calendar" className="text-blue-600 underline">
                カレンダー
              </Link>
              <Link href="/events/create" className="text-blue-600 underline">
                イベント作成
              </Link>
              <Link href="/attendance" className="text-blue-600 underline">
                出席管理
              </Link>
              <Link href="/minutes" className="text-blue-600 underline">
                議事録
              </Link>
              <Link href="/admin" className="text-blue-600 underline">
                管理者
              </Link>
            </nav>
          </div>
          <div className="mx-auto max-w-3xl px-4 pb-3">
            <MemberStatus />
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
