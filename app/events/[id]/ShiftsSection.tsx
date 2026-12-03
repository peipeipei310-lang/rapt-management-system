"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   ページ表示直後に Supabase からシフトと参加者を読み込むのがこの処理の役割。
   そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import {
  formatDate,
  formatTime,
  formatTimeRange,
  jstDayKey,
  localInputToIso,
} from "@/lib/datetime";
import { gradeNameClass } from "@/lib/grade";
import { buildSegments, coversSegment, segmentKey } from "@/lib/segments";
import RoleField from "./RoleField";
import ShiftGridEditor from "./ShiftGridEditor";

type Member = {
  id: string;
  name: string;
  // 回生（手順38）。手順38より前にログインしたままの会員には無いので任意。
  grade?: number;
};

export type Participation = {
  id: number;
  member_id: string;
  member_name: string;
  // 回生（手順38）。phase7.sql 実行前の行には項目自体が無いので任意。
  member_grade?: number | null;
  available_start: string | null;
  available_end: string | null;
  role: string | null;
};

export type Shift = {
  id: number;
  event_id: number;
  role: string;
  start_at: string;
  end_at: string;
  member_id: string | null;
  member_name: string | null;
  // 担当者の回生（手順38）。担当者が参加登録から選ばれたときに、
  // その参加登録の回生を写して記録する。未定・手入力では null（不明）。
  member_grade?: number | null;
  status: string;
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
const smallDangerButtonClass =
  "rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50";
const smallConfirmButtonClass =
  "rounded-lg bg-green-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50";

// 保存されている日時を datetime-local 入力欄の形に変換する
function toDatetimeLocal(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 詳細ページから受け取る情報：このイベントの id と開始・終了日時、それに作成者。
// 開始・終了は、シフト案の自動作成で「参加可能時間とイベント時間の重なり」を
// 計算するために使う。作成者は、シフトの作成・変更を「作成者本人だけ」に
// 制限するために使う（手順27）。
export default function ShiftsSection({
  eventId,
  eventStart,
  eventEnd,
  createdByMemberId,
  createdByMemberName,
}: {
  eventId: number;
  eventStart: string | null;
  eventEnd: string | null;
  createdByMemberId: string | null;
  createdByMemberName: string | null;
}) {
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [participations, setParticipations] = useState<Participation[]>([]);
  // このイベントに登録されている役割の候補（手順30）と必要人数（手順35）。
  // 候補が空なら自由入力のまま。roleCandidates は名前だけの一覧で、
  // 役割の入力欄と表形式表示の列の並びに使う。
  const [roleInfos, setRoleInfos] = useState<
    { name: string; requiredCount: number | null }[]
  >([]);
  const roleCandidates = roleInfos.map((r) => r.name);
  // シフト一覧の見せ方（手順32）：「list」＝今までの一覧、「grid」＝表形式。
  // 手順39で「edit」＝表で編集（ShiftGridEditor）を追加した。
  // 「edit」はシフトを作成・変更できる人（canManage）にだけ出す。
  const [viewMode, setViewMode] = useState<"list" | "grid" | "edit">("list");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  // ログイン中の会員（localStorage から読み取る。未ログインなら null）
  const [member, setMember] = useState<Member | null>(null);

  // シフトを作成・変更できるかどうか：
  //   - 作成者が記録されていないイベント（昔のイベント）は、誰でもできる。
  //   - 作成者が記録されているイベントは、ログイン中の会員のIDが
  //     作成者の会員IDと一致したときだけできる。
  // これは画面側の制限で、データベース側はこれまでどおり誰でも書き込める
  // 設定のまま（簡易ログインは本人確認ではないため）。
  const canManage =
    createdByMemberId == null ||
    (member != null && member.id === createdByMemberId);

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

  // 役割の候補と必要人数を読み込む。event_roles テーブルが無い
  // （phase4.sql 未実行）環境や、required_count の列が無い（phase5.sql
  // 未実行）環境ではエラーになるが、その場合は候補なし（自由入力）
  // として扱う。
  async function loadRoleCandidates() {
    const { data, error } = await supabase
      .from("event_roles")
      .select("name, required_count")
      .eq("event_id", eventId)
      .order("sort_order", { ascending: true });
    if (error) {
      setRoleInfos([]);
      return;
    }
    setRoleInfos(
      (data ?? []).map((r) => ({
        name: r.name as string,
        requiredCount: (r.required_count as number | null) ?? null,
      }))
    );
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
    loadShifts();
    loadParticipations();
    loadRoleCandidates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId]);

  // 担当者の select で選ばれた値から、会員IDと名前と回生の組を取り出す。
  // 値の形は "会員ID" だけでは名前が分からないため、
  // 「会員ID」そのものを値にして、選択肢の一覧から名前と回生を引く。
  // 回生（手順38）は、参加登録に記録されていたものをそのまま写す。
  function memberFromSelect(value: string): {
    member_id: string | null;
    member_name: string | null;
    member_grade: number | null;
  } {
    if (!value) return { member_id: null, member_name: null, member_grade: null };
    const p = participations.find((x) => x.member_id === value);
    return p
      ? {
          member_id: p.member_id,
          member_name: p.member_name,
          member_grade: p.member_grade ?? null,
        }
      : { member_id: null, member_name: null, member_grade: null };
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

    // 役割が空（候補で「その他」を選んで何も書かなかった場合など）は作らない
    if (!role) {
      setMessage("役割を入力してください。");
      setIsSubmitting(false);
      return;
    }

    const { error } = await supabase.from("shifts").insert({
      event_id: eventId,
      role,
      // datetime-local の文字列は東京の時刻として解釈し、ISO 文字列（UTC）で保存する（手順40）。
      start_at: localInputToIso(startAt as string | null),
      end_at: localInputToIso(endAt as string | null),
      member_id: assignee.member_id,
      member_name: assignee.member_name,
      member_grade: assignee.member_grade,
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

    if (!formData.get("role")) {
      setMessage("役割を入力してください。");
      return;
    }

    const { error } = await supabase
      .from("shifts")
      .update({
        role: formData.get("role"),
        // 作成時と同じく、東京の時刻として解釈した ISO 文字列で保存する（手順40）。
        start_at: localInputToIso(formData.get("start_at") as string | null),
        end_at: localInputToIso(formData.get("end_at") as string | null),
        member_id: assignee.member_id,
        member_name: assignee.member_name,
        member_grade: assignee.member_grade,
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
      member_grade: number | null;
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
        // 回生（手順38）：もとになった参加登録の回生をそのまま写す
        member_grade: p.member_grade ?? null,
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
        className={inputClass}
      >
        <option value="">未定</option>
        {participations.map((p) => (
          // 選択肢には名前だけを出す（他人の会員IDは表示しない。手順38）
          <option key={p.id} value={p.member_id}>
            {p.member_name}
          </option>
        ))}
      </select>
    );
  }

  // 役割の入力欄（手順30）：候補が登録されているイベントでは候補から
  // 選ぶ部品（RoleField）を、無いイベントでは今までどおりの自由入力欄を出す。
  function roleField(idPrefix: string, defaultValue: string | null) {
    if (roleCandidates.length > 0) {
      return (
        <RoleField
          candidates={roleCandidates}
          defaultValue={defaultValue}
          idPrefix={idPrefix}
          label="役割"
          required
        />
      );
    }
    return (
      <div>
        <label htmlFor={`${idPrefix}_input`} className={labelClass}>
          役割
        </label>
        <input
          id={`${idPrefix}_input`}
          name="role"
          type="text"
          required
          defaultValue={defaultValue ?? ""}
          className={inputClass}
        />
      </div>
    );
  }

  // 自分のシフトかどうか（手順29・32の目立たせに使う）
  function isOwnShift(s: Shift): boolean {
    return member != null && s.member_id != null && s.member_id === member.id;
  }

  // ===== 表形式表示（手順32）のための集計 =====
  // 列（役割）：候補の登録順に並べ、候補に無い役割は「最初に現れた順」で後ろに足す。
  const gridRoles: string[] = [];
  for (const name of roleCandidates) {
    if (shifts.some((s) => s.role === name) && !gridRoles.includes(name)) {
      gridRoles.push(name);
    }
  }
  for (const s of shifts) {
    if (!gridRoles.includes(s.role)) {
      gridRoles.push(s.role);
    }
  }
  // 行（時間帯）：手順41で「区間」方式に変更した。すべてのシフトの開始・
  // 終了を境界として集め、境界から境界までを1行（区間）にする
  // （lib/segments.ts）。10:00–11:00 のシフトと 10:30–11:30 のシフトが
  // あれば、行は 10:00–10:30、10:30–11:00、11:00–11:30 の3行になり、
  // 各シフトは自分が覆う区間すべてに姿を現す（時刻表のような見え方）。
  // シフト同士が離れていると間に空白の区間ができるので、少なくとも
  // 1件のシフトが覆う区間だけを行にする。
  const gridSegments = buildSegments(
    shifts.map((s) => ({ start: s.start_at, end: s.end_at }))
  ).filter((seg) =>
    shifts.some((s) =>
      coversSegment({ start: s.start_at, end: s.end_at }, seg)
    )
  );
  // 行が複数の日にまたがる場合は、行の見出しに日付も付ける。
  const gridDayKeys = new Set<string>();
  for (const seg of gridSegments) {
    const sk = jstDayKey(seg.start);
    const ek = jstDayKey(seg.end);
    if (sk) gridDayKeys.add(sk);
    if (ek) gridDayKeys.add(ek);
  }
  const gridSpansMultipleDays = gridDayKeys.size > 1;

  // メッセージの見た目：失敗・注意の文は赤、成功の文は緑の箱で出す
  // （文そのものは変えず、表示の色だけを文面から振り分けている）
  const isNoticeMessage =
    message.includes("失敗") ||
    message.includes("ありませんでした") ||
    message.includes("入力してください");
  const messageClass = isNoticeMessage
    ? "mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
    : "mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700";

  return (
    <section className="mt-10 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold">シフト</h2>
      {message && <p className={messageClass}>{message}</p>}
      {createdByMemberId == null ? (
        <p className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
          このイベントは作成者が記録されていないため、誰でもシフトを作成できます。
        </p>
      ) : (
        !canManage && (
          <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            シフトの作成・変更はイベント作成者（{createdByMemberName ?? "作成者"}）のみ可能です。
          </p>
        )
      )}

      {roleInfos.length > 0 && (
        <>
          <h3 className="mt-6 text-lg font-semibold">役割の充足状況</h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-2 font-medium text-gray-600">役割</th>
                  <th className="px-3 py-2 font-medium text-gray-600">
                    必要人数
                  </th>
                  <th className="px-3 py-2 font-medium text-gray-600">
                    シフト確定人数
                  </th>
                  <th className="px-3 py-2 font-medium text-gray-600">
                    希望者数
                  </th>
                  <th className="px-3 py-2 font-medium text-gray-600">状態</th>
                </tr>
              </thead>
              <tbody>
                {roleInfos.map((info) => {
                  // 確定人数：その役割で「確定済み」かつ担当者が決まっている
                  // シフトの数。希望者数：参加登録でその役割を希望した人の数。
                  const confirmedCount = shifts.filter(
                    (s) =>
                      s.role === info.name &&
                      s.status === "confirmed" &&
                      s.member_id != null
                  ).length;
                  const hopefulCount = participations.filter(
                    (p) => p.role === info.name
                  ).length;
                  return (
                    <tr key={info.name}>
                      <td className="border-t border-gray-100 px-3 py-2 font-medium">
                        {info.name}
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {info.requiredCount == null
                          ? "未設定"
                          : `${info.requiredCount}人`}
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {confirmedCount}人
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {hopefulCount}人
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {info.requiredCount == null ? (
                          <span className="text-gray-400">—</span>
                        ) : confirmedCount >= info.requiredCount ? (
                          <span className="rounded-full bg-green-100 px-2 py-0.5 text-xs font-semibold text-green-800">
                            充足
                          </span>
                        ) : (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                            不足 {info.requiredCount - confirmedCount}人
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-gray-500">
            「シフト確定人数」は担当者が決まっている確定済みシフトの数、「希望者数」は参加登録でその役割を希望した人の数です。
          </p>
        </>
      )}

      <h3 className="mt-6 text-lg font-semibold">
        シフト一覧（{shifts.length}件）
      </h3>
      {(shifts.length > 0 || canManage) && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={
              viewMode === "list"
                ? "rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                : "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            }
          >
            一覧
          </button>
          <button
            type="button"
            onClick={() => setViewMode("grid")}
            className={
              viewMode === "grid"
                ? "rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                : "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            }
          >
            表
          </button>
          {canManage && (
            <button
              type="button"
              onClick={() => setViewMode("edit")}
              className={
                viewMode === "edit"
                  ? "rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white"
                  : "rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              }
            >
              表で編集
            </button>
          )}
        </div>
      )}
      {viewMode === "edit" && canManage ? (
        <ShiftGridEditor
          eventId={eventId}
          eventStart={eventStart}
          eventEnd={eventEnd}
          shifts={shifts}
          participations={participations}
          roleCandidates={roleCandidates}
          member={member}
          onChanged={loadShifts}
        />
      ) : shifts.length === 0 ? (
        <p className="mt-2 text-sm text-gray-600">まだシフトはありません。</p>
      ) : viewMode === "grid" ? (
        <>
          <p className="mt-3 text-sm text-gray-600">
            {canManage
              ? "編集は一覧表示か「表で編集」で行ってください。"
              : "編集は一覧表示で行ってください。"}
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-2 font-medium text-gray-600">時間帯</th>
                  {gridRoles.map((role) => (
                    <th
                      key={role}
                      className="px-3 py-2 font-medium text-gray-600"
                    >
                      {role}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {gridSegments.map((seg) => (
                  <tr key={segmentKey(seg)}>
                    <th className="whitespace-nowrap border-t border-gray-100 px-3 py-2 font-medium text-gray-600">
                      {gridSpansMultipleDays
                        ? `${formatDate(seg.start)} ${formatTime(seg.start)}〜${formatTime(seg.end)}`
                        : `${formatTime(seg.start)}〜${formatTime(seg.end)}`}
                    </th>
                    {gridRoles.map((role) => {
                      const cellShifts = shifts.filter(
                        (s) =>
                          s.role === role &&
                          coversSegment(
                            { start: s.start_at, end: s.end_at },
                            seg
                          )
                      );
                      const cellHasOwn = cellShifts.some(isOwnShift);
                      return (
                        <td
                          key={role}
                          className={`border-t border-gray-100 px-3 py-2 ${
                            cellHasOwn ? "bg-sky-100" : ""
                          }`}
                        >
                          {cellShifts.length === 0 ? (
                            <span className="text-gray-400">—</span>
                          ) : (
                            cellShifts.map((s) => (
                              <div key={s.id}>
                                <span className={gradeNameClass(s.member_grade)}>
                                  {s.member_name ?? "未定"}
                                </span>
                                {s.status === "draft" && (
                                  <span className="text-amber-600">
                                    （下書き）
                                  </span>
                                )}
                              </div>
                            ))
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <ul className="mt-3 space-y-3">
          {shifts.map((s) => (
            <li
              key={s.id}
              className={
                isOwnShift(s)
                  ? "rounded-xl border border-sky-300 bg-sky-50 p-4"
                  : "rounded-xl border border-gray-200 bg-gray-50 p-4"
              }
            >
              <p className="font-semibold">
                {s.role}
                {s.status === "draft" && (
                  <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                    AI案（下書き）
                  </span>
                )}
                {isOwnShift(s) && (
                  <span className="ml-2 rounded bg-sky-600 px-2 py-0.5 text-xs text-white">
                    自分のシフト
                  </span>
                )}
              </p>
              {editingId === s.id ? (
                <form
                  onSubmit={(e) => handleEditSubmit(s.id, e)}
                  className="mt-3 space-y-4"
                >
                  {roleField(`edit_role_${s.id}`, s.role)}
                  <div>
                    <label htmlFor={`edit_start_${s.id}`} className={labelClass}>
                      開始日時
                    </label>
                    <input
                      id={`edit_start_${s.id}`}
                      name="start_at"
                      type="datetime-local"
                      required
                      defaultValue={toDatetimeLocal(s.start_at)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor={`edit_end_${s.id}`} className={labelClass}>
                      終了日時
                    </label>
                    <input
                      id={`edit_end_${s.id}`}
                      name="end_at"
                      type="datetime-local"
                      required
                      defaultValue={toDatetimeLocal(s.end_at)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`member_id_edit_${s.id}`}
                      className={labelClass}
                    >
                      担当者
                    </label>
                    {assigneeSelect(s.member_id, `edit_${s.id}`)}
                  </div>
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
                    時間：{formatTimeRange(s.start_at, s.end_at)}
                  </p>
                  <p className="text-sm text-gray-600">
                    担当者：
                    <span className={gradeNameClass(s.member_grade)}>
                      {s.member_name ?? "未定"}
                    </span>
                  </p>
                  {canManage && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {s.status === "draft" && (
                        <button
                          type="button"
                          onClick={() => handleConfirm(s.id)}
                          className={smallConfirmButtonClass}
                        >
                          確定
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingId(s.id)}
                        className={smallSecondaryButtonClass}
                      >
                        編集
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(s.id)}
                        className={smallDangerButtonClass}
                      >
                        削除
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {canManage && (
        <>
          <h3 className="mt-8 text-lg font-semibold">シフトを手動で作成</h3>
          <form onSubmit={handleCreate} className="mt-4 space-y-4">
            {roleField("shift_role", null)}
            <div>
              <label htmlFor="shift_start" className={labelClass}>
                開始日時
              </label>
              <input
                id="shift_start"
                name="start_at"
                type="datetime-local"
                required
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="shift_end" className={labelClass}>
                終了日時
              </label>
              <input
                id="shift_end"
                name="end_at"
                type="datetime-local"
                required
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="member_id_create" className={labelClass}>
                担当者
              </label>
              {assigneeSelect(null, "create")}
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className={primaryButtonClass}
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
            className="mt-3 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-50"
          >
            {isGenerating ? "作成中..." : "シフト案を自動作成（AI案）"}
          </button>
        </>
      )}
    </section>
  );
}
