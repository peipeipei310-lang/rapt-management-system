import { Suspense } from "react";
import MinuteEditor from "./MinuteEditor";

// URLの id をブラウザ側で読む部品（MinuteEditor）を、
// Suspense で包んで表示する器のページ。
// useParams を使う部品は、そのままでは事前レンダリングでエラーになるため、
// この形にするのが Next.js の決まり。
export default function MinuteEditorPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-3xl px-4 py-8">
          <h1 className="text-2xl font-bold md:text-3xl">議事録エディタ</h1>
          <p className="mt-4 text-gray-600">読み込み中...</p>
        </main>
      }
    >
      <MinuteEditor />
    </Suspense>
  );
}
