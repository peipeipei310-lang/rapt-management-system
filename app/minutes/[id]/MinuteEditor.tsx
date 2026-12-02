"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { formatDate } from "@/lib/datetime";

// 議事録のエディタ（編集画面）。
// タイトルと本文（会議の意見のメモ）を編集し、「保存」で書き戻す。
// 保存のたびに updated_at（最終更新日時）を今の時刻に更新する。
export default function MinuteEditor() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [meetingDate, setMeetingDate] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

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
      setIsLoading(false);
    }
    loadMinute();
  }, [id]);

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
      </div>
    </main>
  );
}
