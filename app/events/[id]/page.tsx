import Link from "next/link";
import { supabase } from "@/lib/supabase";
import ParticipationSection from "./ParticipationSection";
import EventActions from "./EventActions";
import ShiftsSection from "./ShiftsSection";

export const instant = false;

export default async function EventDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const { data: event, error } = await supabase
    .from("events")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !event) {
    return (
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="text-2xl font-bold">イベントが見つかりません</h1>
        <p className="mt-4 text-red-600">
          {error ? error.message : "指定されたイベントは存在しません。"}
        </p>
        <p className="mt-6">
          <Link href="/" className="text-blue-600 underline">
            一覧に戻る
          </Link>
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-bold">{event.title}</h1>

      <div className="mt-6 space-y-3">
        <p>場所：{event.location ?? "未設定"}</p>
        <p>内容：{event.description ?? "未設定"}</p>
        <p>開始：{event.start_at ?? "未設定"}</p>
        <p>終了：{event.end_at ?? "未設定"}</p>
      </div>

      <EventActions eventId={event.id} />

      <ParticipationSection eventId={event.id} />

      <ShiftsSection
        eventId={event.id}
        eventStart={event.start_at}
        eventEnd={event.end_at}
      />

      <p className="mt-8">
        <Link href="/" className="text-blue-600 underline">
          一覧に戻る
        </Link>
      </p>
    </main>
  );
}
