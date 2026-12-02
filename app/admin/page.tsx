import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { formatDateTime, formatTimeRange } from "@/lib/datetime";
import { fetchKnownMembers, unansweredMembers } from "@/lib/members";

export const instant = false;

type ParticipationRow = {
  id: number;
  event_id: number;
  member_id: string;
  member_name: string;
  available_start: string | null;
  available_end: string | null;
  role: string | null;
  created_at: string;
};

type ShiftRow = {
  id: number;
  event_id: number;
  role: string;
  start_at: string;
  end_at: string;
  member_id: string | null;
  member_name: string | null;
  status: string;
  created_at: string;
};

export default async function AdminPage() {
  const { data: events, error: eventsError } = await supabase
    .from("events")
    .select("*")
    .order("start_at", { ascending: true });

  if (eventsError) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">Supabase接続エラー</h1>
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {eventsError.message}
        </p>
      </main>
    );
  }

  const { data: participations, error: participationsError } = await supabase
    .from("participations")
    .select("*")
    .order("created_at", { ascending: true });

  // イベントごとに、参加者をグループ分けする
  const byEvent = new Map<number, ParticipationRow[]>();
  if (!participationsError) {
    (participations as ParticipationRow[] | null)?.forEach((p) => {
      const list = byEvent.get(p.event_id) ?? [];
      list.push(p);
      byEvent.set(p.event_id, list);
    });
  }

  // 未回答者を数えるための「アプリが知っている会員全体」（手順34）。
  // 組み立て方は lib/members.ts を参照（記録が一度もない人は含まれない）。
  const universe = await fetchKnownMembers(supabase);

  // シフトも取ってきて、イベントごとにグループ分けする（手順21）
  const { data: shifts, error: shiftsError } = await supabase
    .from("shifts")
    .select("*")
    .order("start_at", { ascending: true });

  const shiftsByEvent = new Map<number, ShiftRow[]>();
  if (!shiftsError) {
    (shifts as ShiftRow[] | null)?.forEach((s) => {
      const list = shiftsByEvent.get(s.event_id) ?? [];
      list.push(s);
      shiftsByEvent.set(s.event_id, list);
    });
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">管理者：参加者・シフト確認</h1>
      <p className="mt-4 text-sm text-gray-600">
        注意：このページは現在、開発段階のため誰でも閲覧できます（安全性を求めない方針のため）。運用を始めるときは、管理者だけが見られる仕組みに変えてください。
      </p>
      {participationsError && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          参加者一覧の取得に失敗しました：{participationsError.message}
          （supabase/participations.sql を実行済みか確認してください）
        </p>
      )}
      {shiftsError && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          シフト一覧の取得に失敗しました：{shiftsError.message}
          （supabase/phase2.sql を実行済みか確認してください）
        </p>
      )}

      <div className="mt-6 space-y-6">
        {events.length === 0 ? (
          <p className="text-gray-600">現在、登録されているイベントはありません。</p>
        ) : (
          events.map((event) => {
            const list = byEvent.get(event.id as number) ?? [];
            return (
              <article
                key={event.id}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
              >
                <h2 className="text-lg font-semibold">
                  <Link
                    href={`/events/${event.id}`}
                    className="text-blue-600 hover:underline"
                  >
                    {event.title}
                  </Link>
                </h2>
                <p className="mt-2 text-sm text-gray-600">
                  開始：{formatDateTime(event.start_at)}
                </p>
                <p className="text-sm text-gray-600">
                  終了：{formatDateTime(event.end_at)}
                </p>
                <p className="mt-3 font-semibold">参加者数：{list.length}人</p>
                {list.length === 0 ? (
                  <p className="mt-2 text-sm text-gray-600">
                    まだ参加登録はありません。
                  </p>
                ) : (
                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-3 py-2 font-medium text-gray-600">名前</th>
                          <th className="px-3 py-2 font-medium text-gray-600">会員ID</th>
                          <th className="px-3 py-2 font-medium text-gray-600">参加可能時間</th>
                          <th className="px-3 py-2 font-medium text-gray-600">希望する役割</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((p) => (
                          <tr key={p.id}>
                            <td className="border-t border-gray-100 px-3 py-2">{p.member_name}</td>
                            <td className="border-t border-gray-100 px-3 py-2">{p.member_id}</td>
                            <td className="border-t border-gray-100 px-3 py-2">
                              {formatTimeRange(p.available_start, p.available_end)}
                            </td>
                            <td className="border-t border-gray-100 px-3 py-2">
                              {p.role ?? "未設定"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {(() => {
                  const unanswered = unansweredMembers(
                    universe,
                    list.map((p) => p.member_id)
                  );
                  return (
                    <>
                      <p className="mt-4 font-semibold">
                        未回答者（{unanswered.length}人）
                      </p>
                      {unanswered.length === 0 ? (
                        <p className="mt-2 text-sm text-gray-600">
                          全員回答済みです。
                        </p>
                      ) : (
                        <p className="mt-2 text-sm text-gray-600">
                          {unanswered.map((m) => m.name).join("、")}
                        </p>
                      )}
                    </>
                  );
                })()}
                {(() => {
                  const shiftList = shiftsByEvent.get(event.id as number) ?? [];
                  return (
                    <>
                      <p className="mt-4 font-semibold">
                        シフト（{shiftList.length}件）
                      </p>
                      {shiftList.length === 0 ? (
                        <p className="mt-2 text-sm text-gray-600">
                          まだシフトはありません。
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1 text-sm text-gray-600">
                          {shiftList.map((s) => (
                            <li key={s.id}>
                              {s.role}：{formatTimeRange(s.start_at, s.end_at)}／担当：
                              {s.member_name ?? "未定"}
                              {s.status === "draft" ? "（AI案・下書き）" : ""}
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  );
                })()}
              </article>
            );
          })
        )}
      </div>

      <p className="mt-8">
        <Link href="/" className="text-blue-600 hover:underline">
          一覧に戻る
        </Link>
      </p>
    </main>
  );
}
