"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

// 詳細ページに置く「編集リンク」と「削除ボタン」の小さな部品。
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
    <div className="mt-6 flex items-center gap-4">
      <Link
        href={`/events/${eventId}/edit`}
        className="rounded border px-3 py-1 text-blue-600 underline"
      >
        編集
      </Link>
      <button
        type="button"
        onClick={handleDelete}
        disabled={isDeleting}
        className="rounded border border-red-600 px-3 py-1 text-red-600"
      >
        {isDeleting ? "削除中..." : "削除"}
      </button>
      {message && <p className="text-red-600">{message}</p>}
    </div>
  );
}
