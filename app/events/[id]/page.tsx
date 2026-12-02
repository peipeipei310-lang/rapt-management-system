import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { formatDateTime } from "@/lib/datetime";
import ParticipationSection from "./ParticipationSection";
import EventActions from "./EventActions";
import UnansweredMembers from "./UnansweredMembers";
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
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">
          イベントが見つかりません
        </h1>
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error ? error.message : "指定されたイベントは存在しません。"}
        </p>
        <p className="mt-6">
          <Link href="/" className="text-blue-600 hover:underline">
            一覧に戻る
          </Link>
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">
        {event.color && (
          <span
            className="mr-2 inline-block h-4 w-4 rounded-full align-middle"
            style={{ backgroundColor: event.color as string }}
          />
        )}
        {event.title}
      </h1>

      <dl className="mt-6 space-y-2 rounded-xl border border-gray-200 bg-white p-5 text-sm shadow-sm">
        <div className="flex gap-2">
          <dt className="w-12 shrink-0 font-medium text-gray-500">場所：</dt>
          <dd className="text-gray-800">{event.location ?? "未設定"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-12 shrink-0 font-medium text-gray-500">内容：</dt>
          <dd className="text-gray-800">{event.description ?? "未設定"}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-12 shrink-0 font-medium text-gray-500">開始：</dt>
          <dd className="text-gray-800">{formatDateTime(event.start_at)}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="w-12 shrink-0 font-medium text-gray-500">終了：</dt>
          <dd className="text-gray-800">{formatDateTime(event.end_at)}</dd>
        </div>
        {event.created_by_member_name && (
          <div className="flex gap-2">
            <dt className="w-16 shrink-0 font-medium text-gray-500">作成者：</dt>
            <dd className="text-gray-800">{event.created_by_member_name}</dd>
          </div>
        )}
      </dl>

      <EventActions
        eventId={event.id}
        createdByMemberId={event.created_by_member_id}
      />

      <ParticipationSection eventId={event.id} />

      <UnansweredMembers eventId={event.id} />

      <ShiftsSection
        eventId={event.id}
        eventStart={event.start_at}
        eventEnd={event.end_at}
        createdByMemberId={event.created_by_member_id}
        createdByMemberName={event.created_by_member_name}
      />

      <p className="mt-8">
        <Link href="/" className="text-blue-600 hover:underline">
          一覧に戻る
        </Link>
      </p>
    </main>
  );
}
