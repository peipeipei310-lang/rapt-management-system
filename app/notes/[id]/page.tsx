import { Suspense } from "react";
import NoteWeek from "./NoteWeek";

// URLの id をブラウザ側で読む部品（NoteWeek）を、
// Suspense で包んで表示する器のページ。
// useParams を使う部品は、そのままでは事前レンダリングでエラーになるため、
// この形にするのが Next.js の決まり（議事録の編集画面と同じ形）。
export default function NoteWeekPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-3xl px-4 py-8">
          <h1 className="text-2xl font-bold md:text-3xl">作業ノート</h1>
          <p className="mt-4 text-gray-600">読み込み中...</p>
        </main>
      }
    >
      <NoteWeek />
    </Suspense>
  );
}
