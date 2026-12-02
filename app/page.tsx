import { supabase } from "@/lib/supabase";
import UnansweredWarning from "./UnansweredWarning";
import EventList, { type EventSummary } from "./EventList";

export const instant = false;

export default async function Home() {
  const { data: events, error } = await supabase
    .from("events")
    .select("*")
    .order("start_at", { ascending: true });

  if (error) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">Supabase接続エラー</h1>
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error.message}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">RAPT管理システム</h1>

      <UnansweredWarning />

      <h2 className="mt-8 text-lg font-semibold">イベント一覧</h2>

      {/* 一覧の表示・検索・「終了したイベント」への振り分けは、
          ブラウザ側の部品 EventList が担当する（手順36）。 */}
      <EventList events={(events ?? []) as EventSummary[]} />
    </main>
  );
}
