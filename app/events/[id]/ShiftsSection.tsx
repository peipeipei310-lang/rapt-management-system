"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   ページ表示直後に Supabase からシフトと参加者を読み込むのがこの処理の役割。
   そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Participation = {
  id: number;
  member_id: string;
  member_name: string;
  available_start: string | null;
  available_end: string | null;
  role: string | null;
};

type Shift = {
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

// 保存されている日時を datetime-local 入力欄の形に変換する
function toDatetimeLocal(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 詳細ページから受け取る情報：このイベントの id と開始・終了日時。
// 開始・終了は、シフト案の自動作成で「参加可能時間とイベント時間の重なり」を
// 計算するために使う。
export default function ShiftsSection({
  eventId,
  eventStart,
  eventEnd,
}: {
  eventId: number;
  eventStart: string | null;
  eventEnd: string | null;
}) {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [participations, setParticipations] = useState<Participation[]>([]);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  async function loadShifts() {
    const { data, error } = await supabase
      .from("shifts")
      .select("*")
      .eq("event_id", eventId)
      .order("start_at", { ascending: true });
    if (error) {
      setMessage(
        `シフト一覧の取得に失敗しました：${error.message}（supabase/phase2.sql を実行済みか確認してください）`
      );
      return;
    }
    setShifts((data ?? []) as Shift[]);
  }

  async function loadParticipations() {
    const { data } = await supabase
      .from("participations")
      .select("*")
      .eq("event_id", eventId)
      .order("created_at", { ascending: true });
    setParticipations((data ?? []) as Participation[]);
  }

  useEffect(() => {
    loadShifts();
    loadParticipations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // 担当者の select で選ばれた値から、会員IDと名前の組を取り出す。
  // 値の形は "会員ID" だけでは名前が分からないため、
  // 「会員ID」そのものを値にして、選択肢の一覧から名前を引く。
  function memberFromSelect(value: string): {
    member_id: string | null;
    member_name: string | null;
  } {
    if (!value) return { member_id: null, member_name: null };
    const p = participations.find((x) => x.member_id === value);
    return p
      ? { member_id: p.member_id, member_name: p.member_name }
      : { member_id: null, member_name: null };
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const form = event.currentTarget;
    const formData = new FormData(form);
    const role = formData.get("role");
    const startAt = formData.get("start_at");
    const endAt = formData.get("end_at");
    const assignee = memberFromSelect(String(formData.get("member_id") ?? ""));

    const { error } = await supabase.from("shifts").insert({
      event_id: eventId,
      role,
      start_at: startAt,
      end_at: endAt,
      member_id: assignee.member_id,
      member_name: assignee.member_name,
      status: "confirmed",
    });

    if (error) {
      setMessage(`シフトの作成に失敗しました：${error.message}`);
      setIsSubmitting(false);
      return;
    }

    setMessage("シフトを作成しました。");
    setIsSubmitting(false);
    form.reset();
    await loadShifts();
  }

  async function handleEditSubmit(
    shiftId: number,
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setMessage("");

    const formData = new FormData(event.currentTarget);
    const assignee = memberFromSelect(String(formData.get("member_id") ?? ""));

    const { error } = await supabase
      .from("shifts")
      .update({
        role: formData.get("role"),
        start_at: formData.get("start_at"),
        end_at: formData.get("end_at"),
        member_id: assignee.member_id,
        member_name: assignee.member_name,
      })
      .eq("id", shiftId);

    if (error) {
      setMessage(`シフトの変更に失敗しました：${error.message}`);
      return;
    }

    setMessage("シフトを変更しました。");
    setEditingId(null);
    await loadShifts();
  }

  async function handleDelete(shiftId: number) {
    if (!window.confirm("このシフトを削除しますか？")) return;
    const { error } = await supabase.from("shifts").delete().eq("id", shiftId);
    if (error) {
      setMessage(`シフトの削除に失敗しました：${error.message}`);
      return;
    }
    setMessage("シフトを削除しました。");
    await loadShifts();
  }

  async function handleConfirm(shiftId: number) {
    const { error } = await supabase
      .from("shifts")
      .update({ status: "confirmed" })
      .eq("id", shiftId);
    if (error) {
      setMessage(`確定に失敗しました：${error.message}`);
      return;
    }
    setMessage("シフト案を確定しました。");
    await loadShifts();
  }

  // シフト案の自動作成（「AI案」ボタン）。
  // 外部のAI（LLM）は使わず、次の決まったルールで案を作る：
  //   参加者ごとに、参加可能時間とイベント時間の「重なり」の部分をシフト案にする。
  //   参加可能時間が未入力の人は、イベント全体の時間を案にする。
  //   役割は、参加登録の「希望する役割」（無ければ「未定」）。
  //   同じ人・同じ開始時間のシフトが既にあれば、二重に作らない。
  async function handleGenerate() {
    setMessage("");
    setIsGenerating(true);

    const eventStartMs = eventStart ? new Date(eventStart).getTime() : null;
    const eventEndMs = eventEnd ? new Date(eventEnd).getTime() : null;

    const drafts: {
      event_id: number;
      role: string;
      start_at: string;
      end_at: string;
      member_id: string;
      member_name: string;
      status: string;
    }[] = [];

    for (const p of participations) {
      let startMs = eventStartMs;
      let endMs = eventEndMs;
      if (p.available_start && p.available_end) {
        const availStart = new Date(p.available_start).getTime();
        const availEnd = new Date(p.available_end).getTime();
        startMs = startMs === null ? availStart : Math.max(startMs, availStart);
        endMs = endMs === null ? availEnd : Math.min(endMs, availEnd);
      }
      // 重なりが空（開始 >= 終了）なら、その人の案は作らない
      if (startMs === null || endMs === null || startMs >= endMs) {
        continue;
      }
      const startIso = new Date(startMs).toISOString();
      // 同じ人・同じ開始時間のシフトが既にある場合は作らない
      const exists = shifts.some(
        (s) => s.member_id === p.member_id && s.start_at === startIso
      );
      if (exists) {
        continue;
      }
      drafts.push({
        event_id: eventId,
        role: p.role ? p.role : "未定",
        start_at: startIso,
        end_at: new Date(endMs).toISOString(),
        member_id: p.member_id,
        member_name: p.member_name,
        status: "draft",
      });
    }

    if (drafts.length === 0) {
      setMessage(
        "作成できるシフト案はありませんでした（参加登録がない、または全員分が作成済みです）。"
      );
      setIsGenerating(false);
      return;
    }

    const { error } = await supabase.from("shifts").insert(drafts);
    if (error) {
      setMessage(`シフト案の作成に失敗しました：${error.message}`);
      setIsGenerating(false);
      return;
    }

    setMessage(`${drafts.length} 件のシフト案を作成しました。内容を確認して「確定」を押してください。`);
    setIsGenerating(false);
    await loadShifts();
  }

  // 担当者を選ぶ select の選択肢（参加者一覧から作る）
  function assigneeSelect(defaultMemberId: string | null, idSuffix: string) {
    return (
      <select
        id={`member_id_${idSuffix}`}
        name="member_id"
        defaultValue={defaultMemberId ?? ""}
        className="mt-1 rounded border px-2 py-1"
      >
        <option value="">未定</option>
        {participations.map((p) => (
          <option key={p.id} value={p.member_id}>
            {p.member_name}（会員ID：{p.member_id}）
          </option>
        ))}
      </select>
    );
  }

  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold">シフト</h2>
      {message && <p className="mt-3">{message}</p>}

      <h3 className="mt-6 text-lg font-semibold">
        シフト一覧（{shifts.length}件）
      </h3>
      {shifts.length === 0 ? (
        <p className="mt-2">まだシフトはありません。</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {shifts.map((s) => (
            <li key={s.id} className="rounded-lg border p-4">
              <p className="font-bold">
                {s.role}
                {s.status === "draft" && (
                  <span className="ml-2 rounded bg-amber-200 px-2 py-0.5 text-xs font-semibold text-amber-900">
                    AI案（下書き）
                  </span>
                )}
              </p>
              {editingId === s.id ? (
                <form
                  onSubmit={(e) => handleEditSubmit(s.id, e)}
                  className="mt-3 space-y-3"
                >
                  <div>
                    <label htmlFor={`edit_role_${s.id}`}>役割</label>
                    <input
                      id={`edit_role_${s.id}`}
                      name="role"
                      type="text"
                      required
                      defaultValue={s.role}
                    />
                  </div>
                  <div>
                    <label htmlFor={`edit_start_${s.id}`}>開始日時</label>
                    <input
                      id={`edit_start_${s.id}`}
                      name="start_at"
                      type="datetime-local"
                      required
                      defaultValue={toDatetimeLocal(s.start_at)}
                    />
                  </div>
                  <div>
                    <label htmlFor={`edit_end_${s.id}`}>終了日時</label>
                    <input
                      id={`edit_end_${s.id}`}
                      name="end_at"
                      type="datetime-local"
                      required
                      defaultValue={toDatetimeLocal(s.end_at)}
                    />
                  </div>
                  <div>
                    <label htmlFor={`member_id_edit_${s.id}`}>担当者</label>
                    {assigneeSelect(s.member_id, `edit_${s.id}`)}
                  </div>
                  <div className="flex gap-3">
                    <button
                      type="submit"
                      className="rounded bg-blue-600 px-3 py-1 text-white"
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded border px-3 py-1"
                    >
                      キャンセル
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <p>
                    時間：{s.start_at} 〜 {s.end_at}
                  </p>
                  <p>担当者：{s.member_name ?? "未定"}</p>
                  <div className="mt-2 flex gap-3">
                    {s.status === "draft" && (
                      <button
                        type="button"
                        onClick={() => handleConfirm(s.id)}
                        className="rounded bg-green-600 px-3 py-1 text-white"
                      >
                        確定
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEditingId(s.id)}
                      className="rounded border px-3 py-1"
                    >
                      編集
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(s.id)}
                      className="rounded border border-red-600 px-3 py-1 text-red-600"
                    >
                      削除
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-8 text-lg font-semibold">シフトを手動で作成</h3>
      <form onSubmit={handleCreate} className="mt-4 space-y-3">
        <div>
          <label htmlFor="shift_role">役割</label>
          <input id="shift_role" name="role" type="text" required />
        </div>
        <div>
          <label htmlFor="shift_start">開始日時</label>
          <input id="shift_start" name="start_at" type="datetime-local" required />
        </div>
        <div>
          <label htmlFor="shift_end">終了日時</label>
          <input id="shift_end" name="end_at" type="datetime-local" required />
        </div>
        <div>
          <label htmlFor="member_id_create">担当者</label>
          {assigneeSelect(null, "create")}
        </div>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded bg-blue-600 px-4 py-2 text-white"
        >
          {isSubmitting ? "作成中..." : "シフトを作成"}
        </button>
      </form>

      <h3 className="mt-8 text-lg font-semibold">シフト案の自動作成</h3>
      <p className="mt-2 text-sm text-gray-600">
        参加登録の「参加可能時間」と「希望する役割」をもとに、決まったルールでシフト案（下書き）を作成します。外部のAI（LLM）は使っていません。案は「確定」を押すまで下書きのままです。
      </p>
      <button
        type="button"
        onClick={handleGenerate}
        disabled={isGenerating}
        className="mt-3 rounded bg-amber-500 px-4 py-2 text-white"
      >
        {isGenerating ? "作成中..." : "シフト案を自動作成（AI案）"}
      </button>
    </section>
  );
}
