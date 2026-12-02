import { Suspense } from "react";
import CreateEventForm from "./CreateEventForm";

// URLのパラメータ（?copyFrom=…）をブラウザ側で読む部品（CreateEventForm）を、
// Suspense で包んで表示する器のページ。
// useSearchParams を使う部品は、そのままでは事前レンダリングでエラーに
// なるため、この形にするのが Next.js の決まり（編集ページと同じ形）。
export default function CreateEventPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-3xl px-4 py-8">
          <h1 className="text-2xl font-bold md:text-3xl">イベント作成</h1>
          <p className="mt-4 text-gray-600">読み込み中...</p>
        </main>
      }
    >
      <CreateEventForm />
    </Suspense>
  );
}
