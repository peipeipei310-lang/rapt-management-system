"use client";

import { useState } from "react";
import Link from "next/link";
import { formatDateTime } from "@/lib/datetime";

// ホーム画面のイベント一覧（手順36）。
// サーバー側のホームページがイベントを取ってきて、この部品に渡す。
// この部品は「検索（タイトル・場所）」と「終わったイベントの振り分け」を
// ブラウザ側で行う。
//   - 終わったイベント＝終了日時（無ければ開始日時）が今より前。
//     「終了したイベント」の見出しの下に、最初は閉じた状態でしまう。
//   - 検索中は、終わったイベントの中の一致も見つけられるように、
//     終わったイベントの欄を自動で開く。

export type EventSummary = {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  start_at: string | null;
  end_at: string | null;
  color: string | null;
};

const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";

export default function EventList({ events }: { events: EventSummary[] }) {
  const [query, setQuery] = useState("");
  const [pastOpen, setPastOpen] = useState(false);
  // 「今」はページを開いた時点のものを使う（再描画のたびに変わらないように
  // 最初の1回だけ決める）。
  const [now] = useState(() => Date.now());

  const q = query.trim().toLowerCase();
  const searching = q !== "";
  const filtered = events.filter((e) => {
    if (!searching) return true;
    const title = (e.title ?? "").toLowerCase();
    const location = (e.location ?? "").toLowerCase();
    return title.includes(q) || location.includes(q);
  });

  function isPast(e: EventSummary): boolean {
    const ref = e.end_at ?? e.start_at;
    if (!ref) return false;
    const t = new Date(ref).getTime();
    return !Number.isNaN(t) && t < now;
  }

  const upcoming = filtered.filter((e) => !isPast(e));
  const past = filtered.filter((e) => isPast(e));
  // 検索中は、閉じた欄の中の一致に気づけるよう自動で開く
  const showPast = pastOpen || searching;

  function card(e: EventSummary) {
    return (
      <article
        key={e.id}
        className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm transition-shadow hover:shadow"
      >
        <h3 className="text-lg font-semibold">
          {e.color && (
            <span
              className="mr-2 inline-block h-3 w-3 rounded-full align-middle"
              style={{ backgroundColor: e.color }}
            />
          )}
          <Link href={`/events/${e.id}`} className="text-blue-600 hover:underline">
            {e.title}
          </Link>
        </h3>
        <dl className="mt-3 space-y-1 text-sm text-gray-600">
          <div className="flex gap-2">
            <dt className="w-12 shrink-0 font-medium text-gray-500">場所</dt>
            <dd>{e.location ?? "未設定"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-12 shrink-0 font-medium text-gray-500">内容</dt>
            <dd>{e.description ?? "未設定"}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-12 shrink-0 font-medium text-gray-500">開始</dt>
            <dd>{formatDateTime(e.start_at)}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-12 shrink-0 font-medium text-gray-500">終了</dt>
            <dd>{formatDateTime(e.end_at)}</dd>
          </div>
        </dl>
      </article>
    );
  }

  if (events.length === 0) {
    return (
      <p className="mt-4 text-gray-600">
        現在、登録されているイベントはありません。
      </p>
    );
  }

  return (
    <>
      <div className="mt-4 flex items-center gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="タイトル・場所で検索"
          aria-label="イベントを検索"
          className={inputClass}
        />
        {searching && (
          <button
            type="button"
            onClick={() => setQuery("")}
            className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            クリア
          </button>
        )}
      </div>
      <p className="mt-2 text-sm text-gray-600">{filtered.length}件</p>

      {filtered.length === 0 ? (
        <p className="mt-4 text-gray-600">条件に合うイベントはありません。</p>
      ) : (
        <>
          {upcoming.length > 0 && (
            <div className="mt-4 space-y-4">{upcoming.map(card)}</div>
          )}
          {past.length > 0 && (
            <div className="mt-8">
              <button
                type="button"
                onClick={() => setPastOpen((v) => !v)}
                className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                {showPast ? "▾" : "▸"} 終了したイベント（{past.length}件）
              </button>
              {showPast && (
                <div className="mt-4 space-y-4 opacity-80">{past.map(card)}</div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
