"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/datetime";
import { fetchAdminIds, isAdminId } from "@/lib/admin";
import { gradeNameClass } from "@/lib/grade";

type Member = {
  id: string;
  name: string;
  // 回生（手順38）。手順38より前にログインしたままの会員には無いので任意。
  grade?: number;
};

// 議事録のエディタ（編集画面）。
// タイトルと本文（会議の意見のメモ）を編集し、「保存」で書き戻す。
// 保存のたびに updated_at（最終更新日時）を今の時刻に更新する。
//
// 削除の出し分け（手順37）：
//   - 作成者が記録されていない議事録（phase6.sql より前に作られたもの）は、
//     イベントの手順27と同じ決まりで、誰でも削除できる。
//   - 作成者が記録されている議事録は、「作成者本人」と「管理者」だけが
//     削除できる。それ以外の人には、ボタン自体を出さず、代わりに注記を出す。
// これは画面側の制限で、データベース側はこれまでどおり誰でも
// 書き込める設定のまま（簡易ログインは本人確認ではないため）。
export default function MinuteEditor() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [meetingDate, setMeetingDate] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  // この議事録の作成者（手順37）。記録が無ければ null（作成者不明）。
  const [createdByMemberId, setCreatedByMemberId] = useState<string | null>(
    null
  );
  const [createdByMemberName, setCreatedByMemberName] = useState<string | null>(
    null
  );
  // 作成者の回生（手順38）。名前の色付けに使う。
  const [createdByMemberGrade, setCreatedByMemberGrade] = useState<
    number | null
  >(null);
  // ログイン中の会員（localStorage から読み取る。未ログインなら null）
  const [member, setMember] = useState<Member | null>(null);
  // 管理者の会員IDの一覧（admins テーブルから読み取る）
  const [adminIds, setAdminIds] = useState<Set<string>>(new Set());
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    async function loadMinute() {
      const { data: minute, error } = await supabase
        .from("minutes")
        .select("*")
        .eq("id", id)
        .single();

      if (error || !minute) {
        setMessage(
          `議事録が見つかりません：${error ? error.message : "指定された議事録は存在しません。"}`
        );
        setIsLoading(false);
        return;
      }

      setTitle(minute.title ?? "");
      setContent(minute.content ?? "");
      setMeetingDate(minute.meeting_date ?? null);
      // phase6.sql 実行前の議事録には作成者の項目自体が無いので、
      // その場合は null（作成者不明）として扱う。
      // 手順38のバグ修正：作成者IDが「空文字（""）」で保存されている
      // 場合も、null（作成者不明）にそろえて扱う。空文字のままだと
      // 「作成者本人か」の判定が誰にも当てはまらず（誰の会員IDも
      // 空文字にはならない）、削除ボタンが出なくなってしまうため。
      // 作成側でも空欄は null にそろえるように直したが、すでに
      // 空文字で保存されてしまった議事録のために、読む側でもそろえる。
      setCreatedByMemberId(
        minute.created_by_member_id ? minute.created_by_member_id : null
      );
      setCreatedByMemberName(
        minute.created_by_member_name ? minute.created_by_member_name : null
      );
      setCreatedByMemberGrade(minute.created_by_member_grade ?? null);

      // 削除の出し分けに使う「ログイン中の会員」と「管理者一覧」も読み取る
      const saved = localStorage.getItem("circle-manager-member");
      if (saved) {
        try {
          setMember(JSON.parse(saved) as Member);
        } catch {
          setMember(null);
        }
      }
      setAdminIds(await fetchAdminIds(supabase));
      setIsLoading(false);
    }
    loadMinute();
  }, [id]);

  // この議事録を削除できるかどうか（上のコメントの決まり）。
  // 念のため、ここでも作成者IDの空文字は null にそろえてから判定する
  // （手順38のバグ修正。読み込み時にそろえているので通常は null に
  // なっているが、判定の直前でも同じ扱いを保証する）。
  const creatorId = createdByMemberId ? createdByMemberId : null;
  const canDelete =
    creatorId == null ||
    (member != null && member.id === creatorId) ||
    isAdminId(member?.id, adminIds);

  async function handleDelete() {
    // 本当に消してよいか、ブラウザの確認ダイアログで聞く
    if (!window.confirm("この議事録を削除しますか？")) {
      return;
    }
    setMessage("");
    setIsDeleting(true);

    const { error } = await supabase.from("minutes").delete().eq("id", id);

    if (error) {
      setMessage(`削除に失敗しました：${error.message}`);
      setIsDeleting(false);
      return;
    }

    router.push("/minutes");
    router.refresh();
  }

  async function handleSave() {
    setMessage("");
    setIsSaving(true);

    const { error } = await supabase
      .from("minutes")
      .update({
        title,
        content,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);

    if (error) {
      setMessage(`保存に失敗しました：${error.message}`);
      setIsSaving(false);
      return;
    }

    setMessage("保存しました。");
    setIsSaving(false);
  }

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">議事録エディタ</h1>
        <p className="mt-4 text-gray-600">読み込み中...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">議事録エディタ</h1>
      <p className="mt-2 text-sm text-gray-600">
        会議の日付：{formatDate(meetingDate)}
      </p>
      {createdByMemberName && (
        <p className="mt-1 text-sm text-gray-600">
          作成者：
          <span className={gradeNameClass(createdByMemberGrade)}>
            {createdByMemberName}
          </span>
        </p>
      )}
      {message && (
        <p
          className={
            message.includes("失敗") || message.includes("見つかりません")
              ? "mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              : "mt-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700"
          }
        >
          {message}
        </p>
      )}

      <div className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div>
          <label htmlFor="minute_title" className="mb-1 block text-sm font-medium text-gray-700">
            タイトル
          </label>
          <input
            id="minute_title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>

        <div className="mt-4">
          <label htmlFor="minute_content" className="mb-1 block text-sm font-medium text-gray-700">
            本文（会議の意見をメモする）
          </label>
          <textarea
            id="minute_content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={20}
            className="min-h-[50vh] w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            placeholder="会議で出た意見をここにメモしてください。"
          />
        </div>

        <div className="mt-4 flex items-center gap-4">
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isSaving ? "保存中..." : "保存"}
          </button>
          <Link href="/minutes" className="text-blue-600 hover:underline">
            議事録一覧に戻る
          </Link>
        </div>

        <div className="mt-6 border-t border-gray-100 pt-4">
          {canDelete ? (
            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
            >
              {isDeleting ? "削除中..." : "この議事録を削除"}
            </button>
          ) : (
            <p className="text-sm text-gray-500">
              削除は作成者と管理者のみ可能です
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
