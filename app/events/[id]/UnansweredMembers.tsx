"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  fetchKnownMembers,
  unansweredMembers,
  type KnownMember,
} from "@/lib/members";
import { gradeNameClass } from "@/lib/grade";

// イベント詳細ページに置く「未回答者（主催側用）」の部品（手順34）。
// 未回答者＝「登録されている会員全体」から「このイベントに
// 参加登録した人」を引いた残り。全体の組み立て方は lib/members.ts を参照
// （手順48で members テーブル基準になりました）。
// 名前の一覧は最初は閉じていて、ボタンで開閉する（人数だけ先に見せる）。
export default function UnansweredMembers({ eventId }: { eventId: number }) {
  const [unanswered, setUnanswered] = useState<KnownMember[] | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    (async () => {
      const universeResult = await fetchKnownMembers(supabase);
      if (universeResult.error) {
        setErrorMessage(
          `会員アカウント（members）の取得に失敗しました：${universeResult.error}（supabase/phase9.sql を実行済みか確認してください）`
        );
        return;
      }
      const universe = universeResult.members;
      const { data, error } = await supabase
        .from("participations")
        .select("member_id")
        .eq("event_id", eventId);
      if (error) {
        setErrorMessage(`未回答者の取得に失敗しました：${error.message}`);
        return;
      }
      setUnanswered(
        unansweredMembers(
          universe,
          (data ?? []).map((p) => p.member_id as string)
        )
      );
    })();
  }, [eventId]);

  return (
    <section className="mt-10 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">未回答者（主催側用）</h2>
      {errorMessage ? (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage}
        </p>
      ) : unanswered === null ? (
        <p className="mt-2 text-sm text-gray-600">読み込み中...</p>
      ) : (
        <>
          <p className="mt-2 text-sm text-gray-600">
            {unanswered.length === 0
              ? "全員回答済みです。"
              : `まだ参加登録をしていない人が ${unanswered.length} 人います。`}
          </p>
          {unanswered.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setIsOpen((v) => !v)}
                className="mt-3 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                {isOpen ? "名前を隠す" : "名前を表示"}
              </button>
              {isOpen && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {unanswered.map((m) => (
                    <li
                      key={m.id}
                      className="rounded-full bg-amber-50 px-3 py-1 text-sm text-amber-800"
                    >
                      {/* 名前は回生ごとの色で表示する（手順38）。
                          他人の会員IDは表示しない（手順38のID非表示ルール）。 */}
                      <span className={gradeNameClass(m.grade)}>{m.name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
          <p className="mt-3 text-xs text-gray-500">
            ※
            この一覧は、登録されている会員全員を「全体」として数えています。
          </p>
        </>
      )}
    </section>
  );
}
