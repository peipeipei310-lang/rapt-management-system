"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

// 詳細ページに置く「編集リンク」「コピーして新規作成リンク（手順33）」と
// 「削除ボタン」の小さな部品。
// 詳細ページ本体はサーバー側で動く部品のため、ボタンへの反応が必要な
// この部分だけをクライアント部品として切り出している。
export default function EventActions({ eventId }: { eventId: number }) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleDelete() {
    // 本当に消してよいか、ブラウザの確認ダイアログで聞く
    if (!window.confirm("このイベントを削除しますか？参加登録とシフトも一緒に削除されます。")) {
      return;
    }
    setMessage("");
    setIsDeleting(true);

    const { error } = await supabase.from("events").delete().eq("id", eventId);

    if (error) {
      setMessage(`削除に失敗しました：${error.message}`);
      setIsDeleting(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      <Link
        href={`/events/${eventId}/edit`}
        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        編集
      </Link>
      <Link
        href={`/events/create?copyFrom=${eventId}`}
        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        コピーして新規作成
      </Link>
      <button
        type="button"
        onClick={handleDelete}
        disabled={isDeleting}
        className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
      >
        {isDeleting ? "削除中..." : "削除"}
      </button>
      {message && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}
