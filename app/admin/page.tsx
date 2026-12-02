import Link from "next/link";
import { supabase } from "@/lib/supabase";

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
      <main className="mx-auto max-w-3xl p-8">
        <h1 className="text-2xl font-bold">Supabase接続エラー</h1>
        <p className="mt-4 text-red-600">{eventsError.message}</p>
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
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-bold">管理者：参加者・シフト確認</h1>
      <p className="mt-4 text-sm text-gray-600">
        注意：このページは現在、開発段階のため誰でも閲覧できます（安全性を求めない方針のため）。運用を始めるときは、管理者だけが見られる仕組みに変えてください。
      </p>
      {participationsError && (
        <p className="mt-4 text-red-600">
          参加者一覧の取得に失敗しました：{participationsError.message}
          （supabase/participations.sql を実行済みか確認してください）
        </p>
      )}
      {shiftsError && (
        <p className="mt-4 text-red-600">
          シフト一覧の取得に失敗しました：{shiftsError.message}
          （supabase/phase2.sql を実行済みか確認してください）
        </p>
      )}

      <div className="mt-6 space-y-6">
        {events.length === 0 ? (
          <p>現在、登録されているイベントはありません。</p>
        ) : (
          events.map((event) => {
            const list = byEvent.get(event.id as number) ?? [];
            return (
              <article key={event.id} className="rounded-lg border p-4">
                <h2 className="text-lg font-bold">
                  <Link
                    href={`/events/${event.id}`}
                    className="text-blue-600 underline"
                  >
                    {event.title}
                  </Link>
                </h2>
                <p className="mt-2">開始：{event.start_at ?? "未設定"}</p>
                <p>終了：{event.end_at ?? "未設定"}</p>
                <p className="mt-2 font-semibold">参加者数：{list.length}人</p>
                {list.length === 0 ? (
                  <p className="mt-2">まだ参加登録はありません。</p>
                ) : (
                  <table className="mt-3 w-full border-collapse text-left text-sm">
                    <thead>
                      <tr>
                        <th className="border px-2 py-1">名前</th>
                        <th className="border px-2 py-1">会員ID</th>
                        <th className="border px-2 py-1">参加可能時間</th>
                        <th className="border px-2 py-1">希望する役割</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((p) => (
                        <tr key={p.id}>
                          <td className="border px-2 py-1">{p.member_name}</td>
                          <td className="border px-2 py-1">{p.member_id}</td>
                          <td className="border px-2 py-1">
                            {p.available_start ?? "未設定"} 〜{" "}
                            {p.available_end ?? "未設定"}
                          </td>
                          <td className="border px-2 py-1">
                            {p.role ?? "未設定"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {(() => {
                  const shiftList = shiftsByEvent.get(event.id as number) ?? [];
                  return (
                    <>
                      <p className="mt-4 font-semibold">
                        シフト（{shiftList.length}件）
                      </p>
                      {shiftList.length === 0 ? (
                        <p className="mt-2">まだシフトはありません。</p>
                      ) : (
                        <ul className="mt-2 space-y-1 text-sm">
                          {shiftList.map((s) => (
                            <li key={s.id}>
                              {s.role}：{s.start_at} 〜 {s.end_at}／担当：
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
        <Link href="/" className="text-blue-600 underline">
          一覧に戻る
        </Link>
      </p>
    </main>
  );
}
