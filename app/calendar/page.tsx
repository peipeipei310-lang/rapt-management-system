"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { EventClickArg, EventInput } from "@fullcalendar/core";
import { supabase } from "@/lib/supabase";

export default function CalendarPage() {
  const router = useRouter();
  const [calendarEvents, setCalendarEvents] = useState<EventInput[]>([]);
  const [message, setMessage] = useState("");

  useEffect(() => {
    async function load() {
      const { data: events, error } = await supabase
        .from("events")
        .select("*")
        .order("start_at", { ascending: true });

      if (error) {
        setMessage(`イベントの取得に失敗しました：${error.message}`);
        return;
      }

      // ログイン中の会員の参加済みイベントを調べる（手順17の色分け用）
      const joinedEventIds = new Set<number>();
      const saved = localStorage.getItem("circle-manager-member");
      if (saved) {
        try {
          const member = JSON.parse(saved) as { id: string; name: string };
          const { data: participations } = await supabase
            .from("participations")
            .select("event_id")
            .eq("member_id", member.id);
          (participations ?? []).forEach((p) => {
            joinedEventIds.add(p.event_id as number);
          });
        } catch {
          // ログイン情報が読めない場合は、すべて通常色で表示する
        }
      }

      setCalendarEvents(
        (events ?? []).map((event) => {
          const joined = joinedEventIds.has(event.id as number);
          // 色の決め方（手順31）：イベント作成時に選んだ色があればそれを
          // 優先する。色の指定が無いイベントは、これまでどおり
          // 参加済み＝緑（#16a34a）、その他＝青（#2563eb）。
          // 選んだ色があるイベントに参加済みの場合は、色では区別できない
          // ので、タイトルの先頭に「✓ 」を付けて参加済みが分かるようにする。
          const customColor = (event.color as string | null) ?? null;
          const color = customColor ?? (joined ? "#16a34a" : "#2563eb");
          const title =
            joined && customColor
              ? `✓ ${event.title as string}`
              : (event.title as string);
          return {
            id: String(event.id),
            title,
            start: (event.start_at as string) ?? undefined,
            end: (event.end_at as string) ?? undefined,
            backgroundColor: color,
            borderColor: color,
          };
        })
      );
    }
    load();
  }, []);

  function handleEventClick(info: EventClickArg) {
    router.push(`/events/${info.event.id}`);
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">カレンダー</h1>

      <p className="mt-4 text-sm text-gray-600">
        色はイベント作成時に選んだ色（未設定の場合は参加済み=緑、その他=青）。✓は参加済みの印
      </p>

      {message && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {message}
        </p>
      )}

      <div className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <FullCalendar
          plugins={[dayGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          locale="ja"
          headerToolbar={{
            left: "prev,next today",
            center: "title",
            right: "dayGridMonth,dayGridWeek",
          }}
          events={calendarEvents}
          eventClick={handleEventClick}
        />
      </div>
    </main>
  );
}
