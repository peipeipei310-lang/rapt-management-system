import Link from "next/link";
import { supabase } from "@/lib/supabase";
import UnansweredWarning from "./UnansweredWarning";

export const instant = false;

export default async function Home() {
  const { data: events, error } = await supabase
    .from("events")
    .select("*")
    .order("start_at", { ascending: true });

  if (error) {
    return (
      <main className="p-8">
        <h1 className="text-2xl font-bold">Supabase接続エラー</h1>
        <p className="mt-4 text-red-600">{error.message}</p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-bold">サークル管理システム</h1>

      <UnansweredWarning />

      <h2 className="mt-8 text-xl font-semibold">イベント一覧</h2>

      <div className="mt-4 space-y-4">
        {events.length === 0 ? (
          <p>現在、登録されているイベントはありません。</p>
        ) : (
          events.map((event) => (
            <article key={event.id} className="rounded-lg border p-4">
              <h3 className="text-lg font-bold">
                <Link
                  href={`/events/${event.id}`}
                  className="text-blue-600 underline"
                >
                  {event.title}
                </Link>
              </h3>
              <p className="mt-2">場所：{event.location ?? "未設定"}</p>
              <p>内容：{event.description ?? "未設定"}</p>
              <p>開始：{event.start_at ?? "未設定"}</p>
              <p>終了：{event.end_at ?? "未設定"}</p>
            </article>
          ))
        )}
      </div>
    </main>
  );
}
