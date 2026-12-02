"use client";

import { FormEvent, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { localInputToIso } from "@/lib/datetime";
import ColorPicker from "../../ColorPicker";
import RoleCandidatesEditor, {
  type RoleCandidate,
} from "../../RoleCandidatesEditor";

// データベースに保存されている日時（例：2026-11-01T04:00:00+00:00）を、
// datetime-local 入力欄が受け付ける形（例：2026-11-01T13:00）に変換する。
// ブラウザのタイムゾーン（日本時間）での表示にそろえるため、
// Date に一度変換してから、年月日時分を取り出して組み立て直す。
function toDatetimeLocal(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function EditEventForm() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startAt, setStartAt] = useState("");
  const [endAt, setEndAt] = useState("");
  // カレンダーの色（手順31）と役割の候補（手順30。手順35で必要人数つき）
  const [color, setColor] = useState<string | null>(null);
  const [roles, setRoles] = useState<RoleCandidate[]>([]);

  useEffect(() => {
    async function loadEvent() {
      const { data: event, error } = await supabase
        .from("events")
        .select("*")
        .eq("id", id)
        .single();

      if (error || !event) {
        setMessage(
          `イベントが見つかりません：${error ? error.message : "指定されたイベントは存在しません。"}`
        );
        setIsLoading(false);
        return;
      }

      setTitle(event.title ?? "");
      setDescription(event.description ?? "");
      setLocation(event.location ?? "");
      setStartAt(toDatetimeLocal(event.start_at));
      setEndAt(toDatetimeLocal(event.end_at));
      setColor((event.color as string | null) ?? null);

      // 役割の候補も読み込む（テーブルが無い環境では候補なしとして扱う）。
      // required_count の列が無い環境（phase5.sql 未実行）では select が
      // エラーになるため、その場合も候補なしとして扱う。
      const { data: roleRows } = await supabase
        .from("event_roles")
        .select("name, required_count")
        .eq("event_id", id)
        .order("sort_order", { ascending: true });
      setRoles(
        (roleRows ?? []).map((r) => ({
          name: r.name as string,
          requiredCount: (r.required_count as number | null) ?? null,
        }))
      );

      setIsLoading(false);
    }
    loadEvent();
  }, [id]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const { error } = await supabase
      .from("events")
      .update({
        title,
        description: description ? description : null,
        location: location ? location : null,
        // 入力欄の文字列は東京の時刻として解釈し、ISO 文字列（UTC）で保存する（手順40）。
        start_at: localInputToIso(startAt),
        end_at: localInputToIso(endAt),
        color,
      })
      .eq("id", id);

    if (error) {
      setMessage(`更新に失敗しました：${error.message}`);
      setIsSubmitting(false);
      return;
    }

    // 役割の候補は「いったん全件削除して、今の候補を登録し直す」方法で
    // 保存する（event_roles には update の許可を用意していないため）。
    const { error: deleteError } = await supabase
      .from("event_roles")
      .delete()
      .eq("event_id", id);
    if (deleteError) {
      setMessage(
        `イベントは更新しましたが、役割の候補の保存に失敗しました：${deleteError.message}`
      );
      setIsSubmitting(false);
      return;
    }
    if (roles.length > 0) {
      const { error: rolesError } = await supabase.from("event_roles").insert(
        roles.map((role, index) => ({
          event_id: Number(id),
          name: role.name,
          required_count: role.requiredCount,
          sort_order: index,
        }))
      );
      if (rolesError) {
        setMessage(
          `イベントは更新しましたが、役割の候補の保存に失敗しました：${rolesError.message}`
        );
        setIsSubmitting(false);
        return;
      }
    }

    router.push(`/events/${id}`);
    router.refresh();
  }

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">イベント編集</h1>
        <p className="mt-4 text-gray-600">読み込み中...</p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">イベント編集</h1>
      {message && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {message}
        </p>
      )}
      <form
        onSubmit={handleSubmit}
        className="mt-6 space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
      >
        <div>
          <label htmlFor="title" className="mb-1 block text-sm font-medium text-gray-700">イベント名</label>
          <input
            id="title"
            name="title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <div>
          <label htmlFor="description" className="mb-1 block text-sm font-medium text-gray-700">イベント内容</label>
          <textarea
            id="description"
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <div>
          <label htmlFor="location" className="mb-1 block text-sm font-medium text-gray-700">開催場所</label>
          <input
            id="location"
            name="location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <div>
          <label htmlFor="start_at" className="mb-1 block text-sm font-medium text-gray-700">開始日時</label>
          <input
            id="start_at"
            name="start_at"
            type="datetime-local"
            required
            value={startAt}
            onChange={(e) => setStartAt(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <div>
          <label htmlFor="end_at" className="mb-1 block text-sm font-medium text-gray-700">終了日時</label>
          <input
            id="end_at"
            name="end_at"
            type="datetime-local"
            required
            value={endAt}
            onChange={(e) => setEndAt(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <ColorPicker value={color} onChange={setColor} />
        <RoleCandidatesEditor roles={roles} onChange={setRoles} />
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {isSubmitting ? "保存中..." : "変更を保存"}
        </button>
      </form>
    </main>
  );
}
