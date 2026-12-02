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
          const color = joined ? "#16a34a" : "#2563eb";
          return {
            id: String(event.id),
            title: event.title as string,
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
    <main className="mx-auto max-w-5xl p-8">
      <h1 className="text-3xl font-bold">カレンダー</h1>

      <div className="mt-4 space-y-1">
        <p>
          <span className="mr-2 inline-block h-3 w-3 rounded-sm bg-[#2563eb]" />
          青＝すべてのイベント
        </p>
        <p>
          <span className="mr-2 inline-block h-3 w-3 rounded-sm bg-[#16a34a]" />
          緑＝自分が参加するイベント
        </p>
      </div>

      {message && <p className="mt-4 text-red-600">{message}</p>}

      <div className="mt-6">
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
