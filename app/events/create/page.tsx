"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "../../../lib/supabase";

export default function CreateEventPage() {
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    const title = formData.get("title");
    const description = formData.get("description");
    const location = formData.get("location");
    const startAt = formData.get("start_at");
    const endAt = formData.get("end_at");

    const { error } = await supabase.from("events").insert({
      title,
      description,
      location,
      start_at: startAt,
      end_at: endAt,
    });

    if (error) {
      setMessage(`登録に失敗しました：${error.message}`);
      setIsSubmitting(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <main>
      <h1>イベント作成</h1>
      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="title">イベント名</label>
          <input id="title" name="title" type="text" required />
        </div>
        <div>
          <label htmlFor="description">イベント内容</label>
          <textarea id="description" name="description" />
        </div>
        <div>
          <label htmlFor="location">開催場所</label>
          <input id="location" name="location" type="text" />
        </div>
        <div>
          <label htmlFor="start_at">開始日時</label>
          <input id="start_at" name="start_at" type="datetime-local" required />
        </div>
        <div>
          <label htmlFor="end_at">終了日時</label>
          <input id="end_at" name="end_at" type="datetime-local" required />
        </div>
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "登録中..." : "イベントを登録"}
        </button>
        {message && <p>{message}</p>}
      </form>
    </main>
  );
}
