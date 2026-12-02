"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { supabase } from "@/lib/supabase";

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
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="text-2xl font-bold">議事録エディタ</h1>
        <p className="mt-4">読み込み中...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-bold">議事録エディタ</h1>
      <p className="mt-2 text-sm text-gray-600">
        会議の日付：{meetingDate ?? "未設定"}
      </p>
      {message && <p className="mt-4 font-semibold">{message}</p>}

      <div className="mt-6">
        <label htmlFor="minute_title">タイトル</label>
        <input
          id="minute_title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="mt-1 w-full rounded border px-3 py-2"
        />
      </div>

      <div className="mt-4">
        <label htmlFor="minute_content">本文（会議の意見をメモする）</label>
        <textarea
          id="minute_content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={20}
          className="mt-1 w-full rounded border px-3 py-2"
          placeholder="会議で出た意見をここにメモしてください。"
        />
      </div>

      <div className="mt-4 flex items-center gap-4">
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="rounded bg-blue-600 px-4 py-2 text-white"
        >
          {isSaving ? "保存中..." : "保存"}
        </button>
        <Link href="/minutes" className="text-blue-600 underline">
          議事録一覧に戻る
        </Link>
      </div>
    </main>
  );
}
