"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   ページ表示直後に Supabase から議事録の一覧を読み込むのがこの処理の役割。
   そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

type Minute = {
  id: number;
  title: string;
  meeting_date: string | null;
  content: string;
  updated_at: string;
};

// 議事録の一覧ページ。タイトルを押すとエディタ（編集画面）へ進む。
// 下のフォームから、新しい議事録を作ってそのままエディタへ進むこともできる。
export default function MinutesPage() {
  const router = useRouter();
  const [minutes, setMinutes] = useState<Minute[]>([]);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function loadMinutes() {
    const { data, error } = await supabase
      .from("minutes")
      .select("*")
      .order("meeting_date", { ascending: false });
    if (error) {
      setMessage(
        `議事録一覧の取得に失敗しました：${error.message}（supabase/phase2.sql を実行済みか確認してください）`
      );
      return;
    }
    setMinutes((data ?? []) as Minute[]);
  }

  useEffect(() => {
    loadMinutes();
  }, []);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const meetingDate = formData.get("meeting_date");

    const { data, error } = await supabase
      .from("minutes")
      .insert({
        title: formData.get("title"),
        meeting_date: meetingDate ? meetingDate : null,
        content: "",
      })
      .select("id")
      .single();

    if (error || !data) {
      setMessage(`議事録の作成に失敗しました：${error ? error.message : "不明なエラー"}`);
      setIsSubmitting(false);
      return;
    }

    router.push(`/minutes/${data.id}`);
  }

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-bold">議事録</h1>
      <p className="mt-4">会議の意見をメモするための議事録の一覧です。</p>
      {message && <p className="mt-4 text-red-600">{message}</p>}

      <h2 className="mt-8 text-xl font-semibold">議事録一覧</h2>
      {minutes.length === 0 ? (
        <p className="mt-3">まだ議事録はありません。</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {minutes.map((m) => (
            <li key={m.id} className="rounded-lg border p-4">
              <Link
                href={`/minutes/${m.id}`}
                className="text-lg font-bold text-blue-600 underline"
              >
                {m.title}
              </Link>
              <p>会議の日付：{m.meeting_date ?? "未設定"}</p>
              <p className="text-sm text-gray-600">
                最終更新：{m.updated_at}
              </p>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-10 text-xl font-semibold">新しい議事録を作る</h2>
      <form onSubmit={handleCreate} className="mt-4 space-y-3">
        <div>
          <label htmlFor="minute_title">タイトル</label>
          <input id="minute_title" name="title" type="text" required />
        </div>
        <div>
          <label htmlFor="minute_meeting_date">会議の日付</label>
          <input id="minute_meeting_date" name="meeting_date" type="date" />
        </div>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-blue-600 px-4 py-2 text-white"
        >
          {isSubmitting ? "作成中..." : "作成して編集する"}
        </button>
      </form>
    </main>
  );
}
