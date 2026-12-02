"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Member = {
  id: string;
  name: string;
};

type EventRow = {
  id: number;
  title: string;
};

// トップページに置く「未回答のイベント」の警告部品。
// ログイン中の会員がまだ参加登録（回答）をしていないイベントを数えて、
// あれば目立つ箱で知らせる。未ログインのときは何も表示しない。
export default function UnansweredWarning() {
  const [member, setMember] = useState<Member | null>(null);
  const [unanswered, setUnanswered] = useState<EventRow[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    async function load() {
      const saved = localStorage.getItem("circle-manager-member");
      if (!saved) {
        setLoaded(true);
        return;
      }
      let current: Member | null = null;
      try {
        current = JSON.parse(saved) as Member;
      } catch {
        current = null;
      }
      if (!current) {
        setLoaded(true);
        return;
      }
      setMember(current);

      // すべてのイベントと、その会員の参加登録を取ってきて比べる
      const { data: events } = await supabase
        .from("events")
        .select("id, title")
        .order("start_at", { ascending: true });
      const { data: participations } = await supabase
        .from("participations")
        .select("event_id")
        .eq("member_id", current.id);

      const answeredIds = new Set(
        (participations ?? []).map((p) => p.event_id as number)
      );
      setUnanswered(
        (events ?? []).filter((e) => !answeredIds.has(e.id as number)) as EventRow[]
      );
      setLoaded(true);
    }
    load();
  }, []);

  if (!loaded || !member || unanswered.length === 0) {
    return null;
  }

  return (
    <section className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 shadow-sm">
      <h2 className="font-bold text-amber-800">
        ⚠ 未回答のイベントが {unanswered.length} 件あります
      </h2>
      <p className="mt-1 text-sm text-amber-800">
        {member.name}さんがまだ参加登録（回答）をしていないイベントです。タイトルを押すと詳細ページで回答できます。
      </p>
      <ul className="mt-2 list-inside list-disc space-y-1">
        {unanswered.map((event) => (
          <li key={event.id}>
            <Link
              href={`/events/${event.id}`}
              className="font-semibold text-blue-700 hover:underline"
            >
              {event.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
