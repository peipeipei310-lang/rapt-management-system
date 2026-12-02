"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchAdminIds, isAdminId } from "@/lib/admin";

type Member = {
  id: string;
  name: string;
};

// 詳細ページに置く「編集リンク」「コピーして新規作成リンク（手順33）」と
// 「削除ボタン」の小さな部品。
// 詳細ページ本体はサーバー側で動く部品のため、ボタンへの反応が必要な
// この部分だけをクライアント部品として切り出している。
//
// 編集・削除の出し分け（手順37）：
//   - 作成者が記録されていないイベント（昔のイベント）は、
//     手順27のシフトと同じ決まりで、誰でも編集・削除できる。
//   - 作成者が記録されているイベントは、「作成者本人」と「管理者」
//     （admins テーブルに会員IDがある人）だけが編集・削除できる。
//     それ以外の人には、ボタン自体を出さず、代わりに注記を出す。
//   - 「コピーして新規作成」は、新しいイベントを作る操作（イベント作成は
//     全員OKという決まり）なので、誰にでも常に出す。
// これは画面側の制限で、データベース側はこれまでどおり誰でも
// 書き込める設定のまま（簡易ログインは本人確認ではないため）。
export default function EventActions({
  eventId,
  createdByMemberId,
}: {
  eventId: number;
  createdByMemberId: string | null;
}) {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  // ログイン中の会員（localStorage から読み取る。未ログインなら null）
  const [member, setMember] = useState<Member | null>(null);
  // 管理者の会員IDの一覧（admins テーブルから読み取る）
  const [adminIds, setAdminIds] = useState<Set<string>>(new Set());
  // 会員と管理者一覧の読み取りが終わったかどうか。
  // 終わるまでは編集・削除ボタンを出さない（権限が無い人に一瞬でも
  // ボタンが見える「ちらつき」を防ぐため）。
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    (async () => {
      const saved = localStorage.getItem("circle-manager-member");
      if (saved) {
        try {
          setMember(JSON.parse(saved) as Member);
        } catch {
          setMember(null);
        }
      }
      setAdminIds(await fetchAdminIds(supabase));
      setIsReady(true);
    })();
  }, []);

  // このイベントを編集・削除できるかどうか（上のコメントの決まり）。
  // 作成者が記録されていないイベントは、読み取り完了を待たずに
  // 最初から「できる」扱いにする。
  const canManageEvent =
    createdByMemberId == null ||
    (member != null && member.id === createdByMemberId) ||
    isAdminId(member?.id, adminIds);
  const showManageButtons = createdByMemberId == null || (isReady && canManageEvent);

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
      {showManageButtons && (
        <Link
          href={`/events/${eventId}/edit`}
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          編集
        </Link>
      )}
      <Link
        href={`/events/create?copyFrom=${eventId}`}
        className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
      >
        コピーして新規作成
      </Link>
      {showManageButtons && (
        <button
          type="button"
          onClick={handleDelete}
          disabled={isDeleting}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
        >
          {isDeleting ? "削除中..." : "削除"}
        </button>
      )}
      {isReady && createdByMemberId != null && !canManageEvent && (
        <p className="text-sm text-gray-500">
          編集・削除はイベント作成者と管理者のみ可能です
        </p>
      )}
      {message && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {message}
        </p>
      )}
    </div>
  );
}
