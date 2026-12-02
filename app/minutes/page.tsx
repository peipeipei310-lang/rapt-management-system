"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   ページ表示直後に Supabase から議事録の一覧を読み込むのがこの処理の役割。
   そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { formatDate, formatDateTime } from "@/lib/datetime";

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
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">議事録</h1>
      <p className="mt-4 text-sm text-gray-600">
        会議の意見をメモするための議事録の一覧です。
      </p>
      {message && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {message}
        </p>
      )}

      <h2 className="mt-8 text-lg font-semibold">議事録一覧</h2>
      {minutes.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600">まだ議事録はありません。</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {minutes.map((m) => (
            <li
              key={m.id}
              className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow"
            >
              <Link
                href={`/minutes/${m.id}`}
                className="text-lg font-semibold text-blue-600 hover:underline"
              >
                {m.title}
              </Link>
              <p className="mt-1 text-sm text-gray-600">
                会議の日付：{formatDate(m.meeting_date)}
              </p>
              <p className="text-sm text-gray-600">
                最終更新：{formatDateTime(m.updated_at)}
              </p>
            </li>
          ))}
        </ul>
      )}

      <section className="mt-10 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">新しい議事録を作る</h2>
        <form onSubmit={handleCreate} className="mt-4 space-y-4">
          <div>
            <label htmlFor="minute_title" className="mb-1 block text-sm font-medium text-gray-700">
              タイトル
            </label>
            <input id="minute_title" name="title" type="text" required className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
          </div>
          <div>
            <label htmlFor="minute_meeting_date" className="mb-1 block text-sm font-medium text-gray-700">
              会議の日付
            </label>
            <input id="minute_meeting_date" name="meeting_date" type="date" className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200" />
          </div>
          <button type="submit" disabled={isSubmitting} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50">
            {isSubmitting ? "作成中..." : "作成して編集する"}
          </button>
        </form>
      </section>
    </main>
  );
}
