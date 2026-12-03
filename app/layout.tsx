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
  // iPhone（Safari）がホーム画面に追加するときの名前（手順43）。
  // タブのタイトル（title）は今回の対象外なので変更していない。
  appleWebApp: {
    title: "RAPT管理システム",
  },
};

// ナビゲーションのリンク1つ分の見た目（全リンク共通）
const navLinkClass =
  "rounded-lg px-3 py-2 text-gray-700 hover:bg-gray-100 hover:text-gray-900";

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
      <body className="flex min-h-full flex-col bg-gray-50 text-gray-900">
        <header className="border-b border-gray-200 bg-white shadow-sm">
          <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <Link href="/" className="text-lg font-bold text-gray-900">
              RAPT管理システム
            </Link>
            <nav className="flex flex-wrap items-center gap-1 text-sm">
              <Link href="/" className={navLinkClass}>
                イベント一覧
              </Link>
              <Link href="/calendar" className={navLinkClass}>
                カレンダー
              </Link>
              <Link href="/events/create" className={navLinkClass}>
                イベント作成
              </Link>
              <Link href="/attendance" className={navLinkClass}>
                出席管理
              </Link>
              <Link href="/minutes" className={navLinkClass}>
                議事録
              </Link>
              <Link href="/notes" className={navLinkClass}>
                作業ノート
              </Link>
              <Link href="/admin" className={navLinkClass}>
                管理者
              </Link>
            </nav>
            <div className="ml-auto">
              <MemberStatus />
            </div>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
