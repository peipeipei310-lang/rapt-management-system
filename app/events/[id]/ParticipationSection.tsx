"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   localStorage はブラウザ側でしか読めないため、表示直後（useEffect）に
   読み取って状態へ入れるのがこの処理の役割。そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatTimeRange, localInputToIso } from "@/lib/datetime";
import { gradeNameClass } from "@/lib/grade";
import RoleField from "./RoleField";

type Member = {
  id: string;
  name: string;
  // 回生（手順38）。手順38より前にログインしたままの会員には無いので任意。
  grade?: number;
};

type Participation = {
  id: number;
  event_id: number;
  member_id: string;
  member_name: string;
  // 回生（手順38）。phase7.sql 実行前の行には項目自体が無いので任意。
  member_grade?: number | null;
  available_start: string | null;
  available_end: string | null;
  role: string | null;
  created_at: string;
};

// 入力欄・ラベル・ボタンの見た目（この部品共通）
const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";
const primaryButtonClass =
  "rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50";
const smallPrimaryButtonClass =
  "rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50";
const smallSecondaryButtonClass =
  "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50";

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
  // このイベントに登録されている役割の候補（手順30）。空なら自由入力のまま。
  const [roleCandidates, setRoleCandidates] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // 参加内容を編集中の行の id（編集中でないときは null）
  const [editingId, setEditingId] = useState<number | null>(null);

  // 役割の候補を読み込む。event_roles テーブルが無い（phase4.sql 未実行）
  // 環境ではエラーになるが、その場合は候補なし（自由入力）として扱う。
  async function loadRoleCandidates() {
    const { data, error } = await supabase
      .from("event_roles")
      .select("name")
      .eq("event_id", eventId)
      .order("sort_order", { ascending: true });
    if (error) {
      setRoleCandidates([]);
      return;
    }
    setRoleCandidates((data ?? []).map((r) => r.name as string));
  }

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
    loadRoleCandidates();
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

    // 参加可能時間は開始・終了の両方が必須（手順45）。
    // 片方だけだと「その時間帯だけ可能」なのか「未設定（全時間可能）」なのか
    // 区別が付かなくなるため、どちらか一方でも空なら登録しない。
    // 入力欄の required だけに頼らず、ここでも必ず確認する。
    if (!availableStart || !availableEnd) {
      setMessage("参加可能時間は開始と終了の両方を入力してください");
      setIsSubmitting(false);
      return;
    }

    const { error } = await supabase.from("participations").insert({
      event_id: eventId,
      member_id: memberId,
      member_name: memberName,
      // 回生（手順38）：ログイン中の会員が持っている回生を一緒に記録する。
      // 未ログイン（入力欄から登録）の場合は回生が無いので null（不明）。
      member_grade: member ? (member.grade ?? null) : null,
      // datetime-local の文字列は東京の時刻として解釈し、ISO 文字列（UTC）で保存する（手順40）。
      // 開始・終了の両方が入っていることは上のチェックで確認済み（手順45）なので、
      // ここに空欄が来ることはない。
      available_start: localInputToIso(availableStart as string | null),
      available_end: localInputToIso(availableEnd as string | null),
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

    // 登録時と同じく、参加可能時間は開始・終了の両方が必須（手順45）。
    // 片方を空にした変更は保存しない（保存済みの値はそのまま残る）。
    if (!availableStart || !availableEnd) {
      setMessage("参加可能時間は開始と終了の両方を入力してください");
      return;
    }

    const { error } = await supabase
      .from("participations")
      .update({
        // 登録時と同じく、東京の時刻として解釈した ISO 文字列で保存する（手順40）。
        available_start: localInputToIso(availableStart as string | null),
        available_end: localInputToIso(availableEnd as string | null),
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

  // メッセージの見た目：失敗・注意の文は赤、成功の文は緑の箱で出す
  // （文そのものは変えず、表示の色だけを文面から振り分けている）
  // 手順45の「両方を入力してください」も注意の文なので、赤に入るよう語句を足した。
  const isNoticeMessage =
    message.includes("失敗") ||
    message.includes("すでに") ||
    message.includes("入力してください");
  const messageClass = isNoticeMessage
    ? "rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
    : "rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700";

  return (
    <section className="mt-10 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">参加登録・参加者一覧</h2>

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        {member ? (
          <p className="text-sm text-gray-700">
            参加者：{member.name}（会員ID：{member.id}）
          </p>
        ) : (
          <>
            <div>
              <label htmlFor="member_id" className={labelClass}>
                会員ID
              </label>
              <input
                id="member_id"
                name="member_id"
                type="text"
                required
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="member_name" className={labelClass}>
                名前
              </label>
              <input
                id="member_name"
                name="member_name"
                type="text"
                required
                className={inputClass}
              />
            </div>
          </>
        )}
        <div>
          <label htmlFor="available_start" className={labelClass}>
            参加可能日時（開始）
          </label>
          <input
            id="available_start"
            name="available_start"
            type="datetime-local"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="available_end" className={labelClass}>
            参加可能日時（終了）
          </label>
          <input
            id="available_end"
            name="available_end"
            type="datetime-local"
            required
            className={inputClass}
          />
        </div>
        {roleCandidates.length > 0 ? (
          <RoleField
            candidates={roleCandidates}
            idPrefix="role"
            label="希望する役割"
          />
        ) : (
          <div>
            <label htmlFor="role" className={labelClass}>
              希望する役割
            </label>
            <input id="role" name="role" type="text" className={inputClass} />
          </div>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className={primaryButtonClass}
        >
          {isSubmitting ? "登録中..." : "参加登録する"}
        </button>
        {message && <p className={messageClass}>{message}</p>}
      </form>

      <h3 className="mt-8 text-lg font-semibold">
        参加者一覧（{participations.length}人）
      </h3>
      {participations.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">
          まだ参加登録はありません。
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {participations.map((p) => (
            <li
              key={p.id}
              className="rounded-xl border border-gray-200 bg-gray-50 p-4"
            >
              <p className="font-semibold">
                {/* 名前は回生ごとの色で表示する（手順38）。
                    他人の会員IDは表示しない（手順38のID非表示ルール）。
                    自分のIDは上の「参加者：」の行にだけ出る。 */}
                <span className={gradeNameClass(p.member_grade)}>
                  {p.member_name}
                </span>
              </p>
              {member && p.member_id === member.id && editingId === p.id ? (
                <form
                  onSubmit={(e) => handleEditSubmit(p.id, e)}
                  className="mt-3 space-y-4"
                >
                  <div>
                    <label
                      htmlFor={`edit_available_start_${p.id}`}
                      className={labelClass}
                    >
                      参加可能日時（開始）
                    </label>
                    <input
                      id={`edit_available_start_${p.id}`}
                      name="available_start"
                      type="datetime-local"
                      required
                      defaultValue={toDatetimeLocal(p.available_start)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`edit_available_end_${p.id}`}
                      className={labelClass}
                    >
                      参加可能日時（終了）
                    </label>
                    <input
                      id={`edit_available_end_${p.id}`}
                      name="available_end"
                      type="datetime-local"
                      required
                      defaultValue={toDatetimeLocal(p.available_end)}
                      className={inputClass}
                    />
                  </div>
                  {roleCandidates.length > 0 ? (
                    <RoleField
                      candidates={roleCandidates}
                      defaultValue={p.role}
                      idPrefix={`edit_role_${p.id}`}
                      label="希望する役割"
                    />
                  ) : (
                    <div>
                      <label htmlFor={`edit_role_${p.id}`} className={labelClass}>
                        希望する役割
                      </label>
                      <input
                        id={`edit_role_${p.id}`}
                        name="role"
                        type="text"
                        defaultValue={p.role ?? ""}
                        className={inputClass}
                      />
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button type="submit" className={smallPrimaryButtonClass}>
                      保存
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className={smallSecondaryButtonClass}
                    >
                      キャンセル
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <p className="mt-1 text-sm text-gray-600">
                    参加可能時間：
                    {formatTimeRange(p.available_start, p.available_end)}
                  </p>
                  <p className="text-sm text-gray-600">
                    希望する役割：{p.role ?? "未設定"}
                  </p>
                  {member && p.member_id === member.id && (
                    <div className="mt-3 flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(p.id)}
                        className={smallSecondaryButtonClass}
                      >
                        編集
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCancel(p.id)}
                        className={smallSecondaryButtonClass}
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
