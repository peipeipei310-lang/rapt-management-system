"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   localStorage はブラウザ側でしか読めないため、表示直後（useEffect）に
   読み取って状態へ入れるのがこの処理の役割。そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Member = {
  id: string;
  name: string;
};

type Participation = {
  id: number;
  event_id: number;
  member_id: string;
  member_name: string;
  available_start: string | null;
  available_end: string | null;
  role: string | null;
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

export default function ParticipationSection({ eventId }: { eventId: number }) {
  const [member, setMember] = useState<Member | null>(null);
  const [participations, setParticipations] = useState<Participation[]>([]);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 参加内容を編集中の行の id（編集中でないときは null）
  const [editingId, setEditingId] = useState<number | null>(null);

  async function loadParticipations() {
    const { data, error } = await supabase
      .from("participations")
      .select("*")
      .eq("event_id", eventId)
      .order("created_at", { ascending: true });

    if (error) {
      setMessage(`参加者一覧の取得に失敗しました：${error.message}`);
      return;
    }
    setParticipations(data ?? []);
  }

  useEffect(() => {
    const saved = localStorage.getItem("circle-manager-member");
    if (saved) {
      try {
        setMember(JSON.parse(saved) as Member);
      } catch {
        setMember(null);
      }
    }
    loadParticipations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const form = event.currentTarget;
    const formData = new FormData(form);
    const memberId = member ? member.id : formData.get("member_id");
    const memberName = member ? member.name : formData.get("member_name");
    const availableStart = formData.get("available_start");
    const availableEnd = formData.get("available_end");
    const role = formData.get("role");

    const { error } = await supabase.from("participations").insert({
      event_id: eventId,
      member_id: memberId,
      member_name: memberName,
      available_start: availableStart ? availableStart : null,
      available_end: availableEnd ? availableEnd : null,
      role: role ? role : null,
    });

    if (error) {
      if (error.code === "23505" || error.message.includes("duplicate")) {
        setMessage("すでに参加登録されています。");
      } else {
        setMessage(`参加登録に失敗しました：${error.message}`);
      }
      setIsSubmitting(false);
      return;
    }

    setMessage("参加登録しました。");
    setIsSubmitting(false);
    form.reset();
    await loadParticipations();
  }

  // 自分の参加内容（参加可能時間・希望する役割）を変更して保存する
  async function handleEditSubmit(
    participationId: number,
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setMessage("");

    const formData = new FormData(event.currentTarget);
    const availableStart = formData.get("available_start");
    const availableEnd = formData.get("available_end");
    const role = formData.get("role");

    const { error } = await supabase
      .from("participations")
      .update({
        available_start: availableStart ? availableStart : null,
        available_end: availableEnd ? availableEnd : null,
        role: role ? role : null,
      })
      .eq("id", participationId);

    if (error) {
      setMessage(`参加内容の変更に失敗しました：${error.message}`);
      return;
    }

    setMessage("参加内容を変更しました。");
    setEditingId(null);
    await loadParticipations();
  }

  async function handleCancel(participationId: number) {
    const { error } = await supabase
      .from("participations")
      .delete()
      .eq("id", participationId);

    if (error) {
      setMessage(`取り消しに失敗しました：${error.message}`);
      return;
    }
    setMessage("参加登録を取り消しました。");
    await loadParticipations();
  }

  return (
    <section className="mt-10">
      <h2 className="text-xl font-semibold">参加登録・参加者一覧</h2>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        {member ? (
          <p>
            参加者：{member.name}（会員ID：{member.id}）
          </p>
        ) : (
          <>
            <div>
              <label htmlFor="member_id">会員ID</label>
              <input id="member_id" name="member_id" type="text" required />
            </div>
            <div>
              <label htmlFor="member_name">名前</label>
              <input id="member_name" name="member_name" type="text" required />
            </div>
          </>
        )}
        <div>
          <label htmlFor="available_start">参加可能日時（開始）</label>
          <input
            id="available_start"
            name="available_start"
            type="datetime-local"
          />
        </div>
        <div>
          <label htmlFor="available_end">参加可能日時（終了）</label>
          <input id="available_end" name="available_end" type="datetime-local" />
        </div>
        <div>
          <label htmlFor="role">希望する役割</label>
          <input id="role" name="role" type="text" />
        </div>
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "登録中..." : "参加登録する"}
        </button>
        {message && <p>{message}</p>}
      </form>

      <h3 className="mt-8 text-lg font-semibold">
        参加者一覧（{participations.length}人）
      </h3>
      {participations.length === 0 ? (
        <p className="mt-2">まだ参加登録はありません。</p>
      ) : (
        <ul className="mt-2 space-y-3">
          {participations.map((p) => (
            <li key={p.id} className="rounded-lg border p-4">
              <p className="font-bold">
                {p.member_name}（会員ID：{p.member_id}）
              </p>
              {member && p.member_id === member.id && editingId === p.id ? (
                <form
                  onSubmit={(e) => handleEditSubmit(p.id, e)}
                  className="mt-3 space-y-3"
                >
                  <div>
                    <label htmlFor={`edit_available_start_${p.id}`}>
                      参加可能日時（開始）
                    </label>
                    <input
                      id={`edit_available_start_${p.id}`}
                      name="available_start"
                      type="datetime-local"
                      defaultValue={toDatetimeLocal(p.available_start)}
                    />
                  </div>
                  <div>
                    <label htmlFor={`edit_available_end_${p.id}`}>
                      参加可能日時（終了）
                    </label>
                    <input
                      id={`edit_available_end_${p.id}`}
                      name="available_end"
                      type="datetime-local"
                      defaultValue={toDatetimeLocal(p.available_end)}
                    />
                  </div>
                  <div>
                    <label htmlFor={`edit_role_${p.id}`}>希望する役割</label>
                    <input
                      id={`edit_role_${p.id}`}
                      name="role"
                      type="text"
                      defaultValue={p.role ?? ""}
                    />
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
                    参加可能時間：{p.available_start ?? "未設定"} 〜{" "}
                    {p.available_end ?? "未設定"}
                  </p>
                  <p>希望する役割：{p.role ?? "未設定"}</p>
                  {member && p.member_id === member.id && (
                    <div className="mt-2 flex gap-3">
                      <button
                        type="button"
                        onClick={() => setEditingId(p.id)}
                        className="rounded border px-3 py-1"
                      >
                        編集
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancel(p.id)}
                        className="rounded border px-3 py-1"
                      >
                        参加を取り消す
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
