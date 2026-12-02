"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";

// データベースに保存されている日時（例：2026-11-01T04:00:00+00:00）を、
// datetime-local 入力欄が受け付ける形（例：2026-11-01T13:00）に変換する。
// ブラウザのタイムゾーン（日本時間）での表示にそろえるため、
// Date に一度変換してから、年月日時分を取り出して組み立て直す。
function toDatetimeLocal(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function EditEventForm() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");

  useEffect(() => {
    async function loadEvent() {
      const { data: event, error } = await supabase
        .from("events")
        .select("*")
        .eq("id", id)
        .single();

      if (error || !event) {
        setMessage(
          `イベントが見つかりません：${error ? error.message : "指定されたイベントは存在しません。"}`
        );
        setIsLoading(false);
        return;
      }

      setTitle(event.title ?? "");
      setDescription(event.description ?? "");
      setLocation(event.location ?? "");
      setStartAt(toDatetimeLocal(event.start_at));
      setEndAt(toDatetimeLocal(event.end_at));
      setIsLoading(false);
    }
    loadEvent();
  }, [id]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const { error } = await supabase
      .from("events")
      .update({
        title,
        description: description ? description : null,
        location: location ? location : null,
        start_at: startAt,
        end_at: endAt,
      })
      .eq("id", id);

    if (error) {
      setMessage(`更新に失敗しました：${error.message}`);
      setIsSubmitting(false);
      return;
    }

    router.push(`/events/${id}`);
    router.refresh();
  }

  if (isLoading) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="text-2xl font-bold">イベント編集</h1>
        <p className="mt-4">読み込み中...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-2xl font-bold">イベント編集</h1>
      {message && <p className="mt-4 text-red-600">{message}</p>}
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div>
          <label htmlFor="title">イベント名</label>
          <input
            id="title"
            name="title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded border px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="description">イベント内容</label>
          <textarea
            id="description"
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded border px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="location">開催場所</label>
          <input
            id="location"
            name="location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="mt-1 w-full rounded border px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="start_at">開始日時</label>
          <input
            id="start_at"
            name="start_at"
            type="datetime-local"
            required
            value={startAt}
            onChange={(e) => setStartAt(e.target.value)}
            className="mt-1 w-full rounded border px-3 py-2"
          />
        </div>
        <div>
          <label htmlFor="end_at">終了日時</label>
          <input
            id="end_at"
            name="end_at"
            type="datetime-local"
            required
            value={endAt}
            onChange={(e) => setEndAt(e.target.value)}
            className="mt-1 w-full rounded border px-3 py-2"
          />
        </div>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-blue-600 px-4 py-2 text-white"
        >
          {isSubmitting ? "保存中..." : "変更を保存"}
        </button>
      </form>
    </main>
  );
}
