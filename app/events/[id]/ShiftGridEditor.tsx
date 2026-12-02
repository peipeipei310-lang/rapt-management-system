"use client";

// シフトの「表で編集」部品（手順39）。
//
// 手順32の表は「見るだけ」だったので、この部品では表のセルを直接
// タップして担当者を出し入れできるようにしました。あわせて、
// 時間枠（縦の行）を自分で決めるための道具もここにあります：
//   - 開始〜終了を間隔（15分・30分・60分）で等分して時間枠を作る
//   - 任意の開始・終了で行を1つ追加する
//   - 決めた時間枠に対してだけ「AI案」を作る（手順39の新しい自動作成）
// 手順22の自動作成（時間も人もまとめて決める）は ShiftsSection 側に
// そのまま残してあり、この部品とは別物です。
//
// 時間枠は、この画面の中だけの状態です。シフトが1件も入っていない
// 時間枠はデータベースに保存されません。セルに人を入れた時点で、
// その時間枠の開始・終了を持つシフトとして保存されます。
import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { formatDate, formatTime, localInputToIso } from "@/lib/datetime";
import { compareGradeDesc, gradeNameClass } from "@/lib/grade";
import type { Participation, Shift } from "./ShiftsSection";

type Member = {
  id: string;
  name: string;
  // 回生（手順38）。手順38より前にログインしたままの会員には無いので任意。
  grade?: number;
};

// 時間枠（縦の行）1つ分。start / end は、常に「本当の瞬間を表す
// ISO 文字列」で持つ（手順40）。
// 入力欄の文字列（タイムゾーンを持たない壁時計の文字列）は、時間枠を
// 作った瞬間に localInputToIso で ISO 文字列へ変換してからここへ入れる。
// 既存シフトから組み立てる時間枠は、データベースにある ISO 文字列を
// そのまま使う。つまり、この状態に入った後の値は二度と変換しないため、
// 既存シフト由来の時間枠が二重に 9 時間ずれることはない。
type Slot = {
  start: string;
  end: string;
};

// 入力欄・ラベル・ボタンの見た目（ShiftsSection と共通の形）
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

// 保存されている日時を datetime-local 入力欄の形に変換する
// （ShiftsSection と同じ変換。ブラウザの地方時で組み立てる）
function toDatetimeLocal(value: string | null): string {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function msOf(value: string): number {
  return new Date(value).getTime();
}

function slotKeyOf(slot: Slot): string {
  return `${msOf(slot.start)}|${msOf(slot.end)}`;
}

function sortSlots(slots: Slot[]): Slot[] {
  return [...slots].sort((a, b) => {
    const d = msOf(a.start) - msOf(b.start);
    return d !== 0 ? d : msOf(a.end) - msOf(b.end);
  });
}

// 参加登録の「参加可能時間」が、その時間枠と重なるかどうか。
// 参加可能時間が未入力の人は「重なる（条件に合う）」として扱う
// （手順22の自動作成と同じ考え方）。
function overlapsSlot(p: Participation, slot: Slot): boolean {
  if (!p.available_start || !p.available_end) return true;
  const availStart = msOf(p.available_start);
  const availEnd = msOf(p.available_end);
  return availStart < msOf(slot.end) && msOf(slot.start) < availEnd;
}

export default function ShiftGridEditor({
  eventId,
  eventStart,
  eventEnd,
  shifts,
  participations,
  roleCandidates,
  member,
  onChanged,
}: {
  eventId: number;
  eventStart: string | null;
  eventEnd: string | null;
  shifts: Shift[];
  participations: Participation[];
  // 役割の候補（手順30）。登録順のまま受け取る。
  roleCandidates: string[];
  member: Member | null;
  // シフトを追加・削除したら、親（ShiftsSection）に読み直してもらう合図。
  onChanged: () => Promise<void>;
}) {
  // 時間枠の一覧。null の間は「まだ自分で決めていない」という意味で、
  // 既存シフトの (開始, 終了) の組から自動で組み立てる。時間枠を作る・
  // 行を足す・行を消すのどれかをした時点で、明示的な一覧に切り替わる。
  const [slots, setSlots] = useState<Slot[] | null>(null);
  // 時間枠を作るための入力（初期値はイベントの開始・終了）
  const [genStart, setGenStart] = useState<string>(toDatetimeLocal(eventStart));
  const [genEnd, setGenEnd] = useState<string>(toDatetimeLocal(eventEnd));
  const [intervalMin, setIntervalMin] = useState<number>(30);
  // 行を追加するための入力
  const [addStart, setAddStart] = useState<string>("");
  const [addEnd, setAddEnd] = useState<string>("");
  // いま開いているセルの編集パネル（時間枠のキーと役割で覚える）
  const [selectedCell, setSelectedCell] = useState<{
    slotKey: string;
    role: string;
  } | null>(null);
  const [message, setMessage] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [isFilling, setIsFilling] = useState(false);

  // 列（役割）：候補の登録順に並べ、候補に無い役割（既存シフトにある
  // もの）は「最初に現れた順」で後ろに足す。手順32の表と並びの決まりは
  // 同じだが、こちらは「まだシフトが無い候補の役割」も列に出す
  // （出さないと、誰も入っていない役割に最初の1人を入れられないため）。
  const columns: string[] = [];
  for (const name of roleCandidates) {
    if (!columns.includes(name)) {
      columns.push(name);
    }
  }
  for (const s of shifts) {
    if (!columns.includes(s.role)) {
      columns.push(s.role);
    }
  }

  // 実際に使う時間枠の一覧（自分で決めていなければ既存シフトから組み立てる）
  const derivedSlots: Slot[] = [];
  for (const s of shifts) {
    const key = `${msOf(s.start_at)}|${msOf(s.end_at)}`;
    if (!derivedSlots.some((x) => slotKeyOf(x) === key)) {
      derivedSlots.push({ start: s.start_at, end: s.end_at });
    }
  }
  const effectiveSlots = sortSlots(slots ?? derivedSlots);

  // 行見出しに日付を付けるかどうか（複数の日にまたがる場合だけ付ける）
  const dayKeys = new Set<string>();
  for (const slot of effectiveSlots) {
    dayKeys.add(formatDate(slot.start));
    dayKeys.add(formatDate(slot.end));
  }
  const spansMultipleDays = dayKeys.size > 1;

  function rowLabel(slot: Slot): string {
    return spansMultipleDays
      ? `${formatDate(slot.start)} ${formatTime(slot.start)}〜${formatTime(slot.end)}`
      : `${formatTime(slot.start)}〜${formatTime(slot.end)}`;
  }

  // そのセル（時間枠×役割）に入っているシフトの一覧。
  // 日時は文字列の形が保存方法で少し違うことがあるので、文字列の一致
  // ではなく「時刻（ミリ秒）」で比べる。
  function cellShiftsOf(slot: Slot, role: string): Shift[] {
    return shifts.filter(
      (s) =>
        msOf(s.start_at) === msOf(slot.start) &&
        msOf(s.end_at) === msOf(slot.end) &&
        s.role === role
    );
  }

  function isOwnShift(s: Shift): boolean {
    return member != null && s.member_id != null && s.member_id === member.id;
  }

  // 開始〜終了を間隔で等分して、時間枠の一覧を作り直す。
  // 入力欄の文字列は、この関数の中でだけ localInputToIso へ渡す。
  // 変換後の ISO 文字列を時間枠の状態に入れるため、保存時はそのまま使える。
  function handleBuildSlots() {
    setMessage("");
    const startIso = localInputToIso(genStart);
    const endIso = localInputToIso(genEnd);
    if (!startIso || !endIso) {
      setMessage("時間枠の開始と終了を入力してください。");
      return;
    }
    const startMs = msOf(startIso);
    const endMs = msOf(endIso);
    if (startMs >= endMs) {
      setMessage("時間枠の終了は、開始より後の時刻にしてください。");
      return;
    }
    const built: Slot[] = [];
    let t = startMs;
    while (t < endMs) {
      const chunkEnd = Math.min(t + intervalMin * 60 * 1000, endMs);
      built.push({
        start: new Date(t).toISOString(),
        end: new Date(chunkEnd).toISOString(),
      });
      t = chunkEnd;
    }
    setSlots(built);
    setSelectedCell(null);
    setMessage(
      `${built.length} 件の時間枠を作りました。セルをタップすると、その時間・役割に人を入れられます。`
    );
  }

  // 任意の開始・終了で、時間枠の行を1つ追加する。
  // 時間枠を作る場合と同じく、入力欄の文字列はここで ISO 文字列へ
  // 変換してから時間枠の状態へ入れる（手順40）。
  function handleAddSlot() {
    setMessage("");
    const startIso = localInputToIso(addStart);
    const endIso = localInputToIso(addEnd);
    if (!startIso || !endIso) {
      setMessage("追加する行の開始と終了を入力してください。");
      return;
    }
    const startMs = msOf(startIso);
    const endMs = msOf(endIso);
    if (startMs >= endMs) {
      setMessage("追加する行の終了は、開始より後の時刻にしてください。");
      return;
    }
    const next = sortSlots([
      ...effectiveSlots,
      {
        start: startIso,
        end: endIso,
      },
    ]);
    // 同じ (開始, 終了) の行が重複しないようにする
    const deduped = next.filter(
      (slot, i) => next.findIndex((x) => slotKeyOf(x) === slotKeyOf(slot)) === i
    );
    setSlots(deduped);
    setAddStart("");
    setAddEnd("");
  }

  // 時間枠の行を消す。この画面の行一覧から消えるだけで、その時間帯の
  // シフト自体は消えない（シフトは一覧表示で確認・削除できる）。
  function handleRemoveSlot(slot: Slot) {
    setSlots(effectiveSlots.filter((x) => slotKeyOf(x) !== slotKeyOf(slot)));
    if (selectedCell && selectedCell.slotKey === slotKeyOf(slot)) {
      setSelectedCell(null);
    }
  }

  // セルから担当者を1人外す（シフトの行そのものを削除する）。
  async function handleRemoveShift(shift: Shift) {
    setMessage("");
    setIsWorking(true);
    const { error } = await supabase.from("shifts").delete().eq("id", shift.id);
    if (error) {
      setMessage(`削除に失敗しました：${error.message}`);
      setIsWorking(false);
      return;
    }
    setMessage("担当者を外しました。");
    setIsWorking(false);
    await onChanged();
  }

  // セルに担当者を追加する（確定済みシフトとして保存する）。
  async function insertAssignee(
    slot: Slot,
    role: string,
    assignee: {
      member_id: string | null;
      member_name: string;
      member_grade: number | null;
    }
  ) {
    const { error } = await supabase.from("shifts").insert({
      event_id: eventId,
      role,
      start_at: slot.start,
      end_at: slot.end,
      member_id: assignee.member_id,
      member_name: assignee.member_name,
      member_grade: assignee.member_grade,
      status: "confirmed",
    });
    if (error) {
      setMessage(`追加に失敗しました：${error.message}`);
      return false;
    }
    setMessage("担当者を追加しました。");
    await onChanged();
    return true;
  }

  async function handleAddPerson(slot: Slot, role: string, p: Participation) {
    setMessage("");
    setIsWorking(true);
    await insertAssignee(slot, role, {
      member_id: p.member_id,
      member_name: p.member_name,
      // 回生（手順38）：参加登録に記録されていた回生をそのまま写す
      member_grade: p.member_grade ?? null,
    });
    setIsWorking(false);
  }

  async function handleAddFreeName(slot: Slot, role: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) {
      setMessage("名前を入力してください。");
      return false;
    }
    setMessage("");
    setIsWorking(true);
    const ok = await insertAssignee(slot, role, {
      member_id: null,
      member_name: trimmed,
      member_grade: null,
    });
    setIsWorking(false);
    return ok;
  }

  // 「この時間枠でAI案を作成」：自分で決めた時間枠と役割の表のうち、
  // まだ誰も入っていないセルだけを対象に、決まったルールで下書きを置く。
  // 外部のAI（LLM）は使っていない（このアプリの「AI案」の約束どおり）。
  // ルール：
  //   - 時間枠の上から順に、役割の左から順にセルを見る
  //   - 既にシフトがあるセル（下書き・確定のどちらでも）は飛ばす
  //   - 候補は「参加可能時間がその時間枠と重なる人」。参加可能時間が
  //     未入力の人は重なるものとして扱う
  //   - その時間帯と重なる別のシフトに既に入っている人は候補から外す
  //     （同じ時間に2か所へは入らない）
  //   - 候補の中では「その役割を希望した人」を優先し、次に回生が
  //     大きい順、同じ回生では名前順で、最初に残った1人を置く
  async function handleAiFill() {
    setMessage("");
    if (effectiveSlots.length === 0) {
      setMessage("先に時間枠を作ってください。");
      return;
    }
    setIsFilling(true);

    // 作業中の「埋まり具合」は、既存シフト＋この場で作った下書きで見る
    const occupied: {
      role: string;
      start_at: string;
      end_at: string;
      member_id: string | null;
    }[] = shifts.map((s) => ({
      role: s.role,
      start_at: s.start_at,
      end_at: s.end_at,
      member_id: s.member_id,
    }));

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

    for (const slot of effectiveSlots) {
      for (const role of columns) {
        // 既にシフトがあるセルは飛ばす
        const cellFilled = occupied.some(
          (s) =>
            msOf(s.start_at) === msOf(slot.start) &&
            msOf(s.end_at) === msOf(slot.end) &&
            s.role === role
        );
        if (cellFilled) continue;

        // その時間帯と重なるシフトに入っている人は候補から外す
        const busyMemberIds = new Set(
          occupied
            .filter(
              (s) =>
                s.member_id != null &&
                msOf(s.start_at) < msOf(slot.end) &&
                msOf(slot.start) < msOf(s.end_at)
            )
            .map((s) => s.member_id as string)
        );
        const candidates = participations.filter(
          (p) => overlapsSlot(p, slot) && !busyMemberIds.has(p.member_id)
        );
        if (candidates.length === 0) continue;

        // 希望する役割の人を先にし、あとは回生が大きい順・名前順
        const sorted = [...candidates].sort((a, b) => {
          const ra = a.role === role ? 0 : 1;
          const rb = b.role === role ? 0 : 1;
          if (ra !== rb) return ra - rb;
          return compareGradeDesc(
            { grade: a.member_grade ?? null, name: a.member_name },
            { grade: b.member_grade ?? null, name: b.member_name }
          );
        });
        const picked = sorted[0];
        const draft = {
          event_id: eventId,
          role,
          start_at: slot.start,
          end_at: slot.end,
          member_id: picked.member_id,
          member_name: picked.member_name,
          member_grade: picked.member_grade ?? null,
          status: "draft",
        };
        drafts.push(draft);
        occupied.push(draft);
      }
    }

    if (drafts.length === 0) {
      setMessage(
        "作成できるシフト案はありませんでした（空いているセルがない、または条件に合う人がいません）。"
      );
      setIsFilling(false);
      return;
    }

    const { error } = await supabase.from("shifts").insert(drafts);
    if (error) {
      setMessage(`シフト案の作成に失敗しました：${error.message}`);
      setIsFilling(false);
      return;
    }

    setMessage(
      `${drafts.length} 件のシフト案を作成しました。内容を確認して、一覧表示で「確定」を押してください。`
    );
    setIsFilling(false);
    await onChanged();
  }

  const isNoticeMessage =
    message.includes("失敗") ||
    message.includes("ありませんでした") ||
    message.includes("入力してください") ||
    message.includes("後にしてください") ||
    message.includes("作ってください");
  const messageClass = isNoticeMessage
    ? "mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
    : "mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700";

  // いま開いているセルの情報（時間枠が消えていたらパネルは出さない）
  const selectedSlot = selectedCell
    ? (effectiveSlots.find((s) => slotKeyOf(s) === selectedCell.slotKey) ??
      null)
    : null;

  return (
    <div className="mt-3">
      <p className="text-sm text-gray-600">
        まず時間枠（縦の行）を決めてから、セルをタップして担当者を入れます。シフトが入っていない時間枠は、この画面の中だけのもので、保存はされません（セルに人を入れた時点で、その時間のシフトとして保存されます）。時間枠の行を消しても、その時間帯のシフト自体は消えません。既存のシフトは、開始・終了が時間枠と一致するセルに表示されます。
      </p>
      {message && <p className={messageClass}>{message}</p>}

      <h4 className="mt-5 text-base font-semibold">時間枠を決める</h4>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="grid_gen_start" className={labelClass}>
            開始
          </label>
          <input
            id="grid_gen_start"
            type="datetime-local"
            value={genStart}
            onChange={(e) => setGenStart(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="grid_gen_end" className={labelClass}>
            終了
          </label>
          <input
            id="grid_gen_end"
            type="datetime-local"
            value={genEnd}
            onChange={(e) => setGenEnd(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="grid_interval" className={labelClass}>
            間隔
          </label>
          <select
            id="grid_interval"
            value={intervalMin}
            onChange={(e) => setIntervalMin(Number(e.target.value))}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          >
            <option value={15}>15分</option>
            <option value={30}>30分</option>
            <option value={60}>60分</option>
          </select>
        </div>
        <button
          type="button"
          onClick={handleBuildSlots}
          className={primaryButtonClass}
        >
          時間枠を作る
        </button>
        <button
          type="button"
          onClick={handleAiFill}
          disabled={isFilling || effectiveSlots.length === 0}
          className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-50"
        >
          {isFilling ? "作成中..." : "この時間枠でAI案を作成"}
        </button>
      </div>
      <p className="mt-2 text-xs text-gray-500">
        「時間枠を作る」は、今の時間枠の一覧を、開始〜終了を間隔で等分したものに置き換えます。「この時間枠でAI案を作成」は、まだ誰も入っていないセルにだけ、参加可能時間が合う人を下書きで置きます（同じ時間帯に2か所へは入りません）。
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="grid_add_start" className={labelClass}>
            行の追加：開始
          </label>
          <input
            id="grid_add_start"
            type="datetime-local"
            value={addStart}
            onChange={(e) => setAddStart(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <div>
          <label htmlFor="grid_add_end" className={labelClass}>
            終了
          </label>
          <input
            id="grid_add_end"
            type="datetime-local"
            value={addEnd}
            onChange={(e) => setAddEnd(e.target.value)}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <button
          type="button"
          onClick={handleAddSlot}
          className={smallSecondaryButtonClass}
        >
          行を追加
        </button>
      </div>

      {columns.length === 0 ? (
        <p className="mt-5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
          役割の候補が登録されておらず、シフトもまだありません。先にイベントの編集で役割の候補を登録するか、一覧表示の「シフトを手動で作成」で役割のあるシフトを作ってください。
        </p>
      ) : effectiveSlots.length === 0 ? (
        <p className="mt-5 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
          まだ時間枠がありません。上の「時間枠を作る」か「行を追加」で、時間枠を決めてください。
        </p>
      ) : (
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-3 py-2 font-medium text-gray-600">時間帯</th>
                {columns.map((role) => (
                  <th
                    key={role}
                    className="px-3 py-2 font-medium text-gray-600"
                  >
                    {role}
                  </th>
                ))}
                <th className="px-3 py-2 font-medium text-gray-600">行</th>
              </tr>
            </thead>
            <tbody>
              {effectiveSlots.map((slot) => (
                <tr key={slotKeyOf(slot)}>
                  <th className="whitespace-nowrap border-t border-gray-100 px-3 py-2 font-medium text-gray-600">
                    {rowLabel(slot)}
                  </th>
                  {columns.map((role) => {
                    const cell = cellShiftsOf(slot, role);
                    const cellHasOwn = cell.some(isOwnShift);
                    const isSelected =
                      selectedCell != null &&
                      selectedCell.slotKey === slotKeyOf(slot) &&
                      selectedCell.role === role;
                    return (
                      <td
                        key={role}
                        className={`border-t border-gray-100 p-1.5 ${
                          cellHasOwn ? "bg-sky-100" : ""
                        }`}
                      >
                        <button
                          type="button"
                          disabled={isWorking}
                          onClick={() =>
                            setSelectedCell(
                              isSelected
                                ? null
                                : { slotKey: slotKeyOf(slot), role }
                            )
                          }
                          className={`min-h-11 w-full rounded-lg border px-2 py-2 text-left align-top text-sm disabled:opacity-50 ${
                            isSelected
                              ? "border-blue-500 bg-blue-50 ring-2 ring-blue-200"
                              : "border-gray-200 bg-white hover:border-blue-300 hover:bg-blue-50"
                          }`}
                        >
                          {cell.length === 0 ? (
                            <span className="text-gray-400">＋追加</span>
                          ) : (
                            cell.map((s) => (
                              <span key={s.id} className="block">
                                <span
                                  className={gradeNameClass(s.member_grade)}
                                >
                                  {s.member_name ?? "未定"}
                                </span>
                                {s.status === "draft" && (
                                  <span className="text-amber-600">
                                    （下書き）
                                  </span>
                                )}
                              </span>
                            ))
                          )}
                        </button>
                      </td>
                    );
                  })}
                  <td className="border-t border-gray-100 px-3 py-2">
                    <button
                      type="button"
                      onClick={() => handleRemoveSlot(slot)}
                      className={smallDangerButtonClass}
                    >
                      削除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedCell && selectedSlot && (
        <CellEditorPanel
          key={`${selectedCell.slotKey}|${selectedCell.role}`}
          slot={selectedSlot}
          role={selectedCell.role}
          cellShifts={cellShiftsOf(selectedSlot, selectedCell.role)}
          participations={participations}
          isWorking={isWorking}
          onRemoveShift={handleRemoveShift}
          onAddPerson={handleAddPerson}
          onAddFreeName={handleAddFreeName}
          onClose={() => setSelectedCell(null)}
        />
      )}
    </div>
  );
}

// セル1つ分の編集パネル。表の下に直接出る（モーダルにはしない）。
// 親から key を付け替えてもらうことで、別のセルを開いたときに
// 選択中の人・名前入力が自動で初期化される。
function CellEditorPanel({
  slot,
  role,
  cellShifts,
  participations,
  isWorking,
  onRemoveShift,
  onAddPerson,
  onAddFreeName,
  onClose,
}: {
  slot: Slot;
  role: string;
  cellShifts: Shift[];
  participations: Participation[];
  isWorking: boolean;
  onRemoveShift: (shift: Shift) => Promise<void>;
  onAddPerson: (
    slot: Slot,
    role: string,
    p: Participation
  ) => Promise<void>;
  onAddFreeName: (slot: Slot, role: string, name: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [selectedPersonId, setSelectedPersonId] = useState("");
  const [freeName, setFreeName] = useState("");

  // このセルに既に入っている人の会員ID（候補の選択肢から外すため）
  const assignedMemberIds = new Set(
    cellShifts
      .map((s) => s.member_id)
      .filter((id): id is string => id != null)
  );
  const selectable = participations.filter(
    (p) => !assignedMemberIds.has(p.member_id)
  );
  // 「参加条件に合う人」＝参加可能時間がこの時間枠と重なる人。
  // 参加可能時間が未入力の人もここに入る（その旨は下に注記する）。
  const fitting = selectable
    .filter((p) => overlapsSlot(p, slot))
    .sort((a, b) =>
      compareGradeDesc(
        { grade: a.member_grade ?? null, name: a.member_name },
        { grade: b.member_grade ?? null, name: b.member_name }
      )
    );
  const others = selectable
    .filter((p) => !overlapsSlot(p, slot))
    .sort((a, b) =>
      compareGradeDesc(
        { grade: a.member_grade ?? null, name: a.member_name },
        { grade: b.member_grade ?? null, name: b.member_name }
      )
    );
  const hasNoAvailability = participations.some(
    (p) => !p.available_start || !p.available_end
  );

  function optionLabel(p: Participation): string {
    // 選択肢には名前だけを出す（他人の会員IDは表示しない。手順38）
    return p.role === role ? `${p.member_name}（希望）` : p.member_name;
  }

  async function handleAddSelected() {
    const p = participations.find((x) => x.member_id === selectedPersonId);
    if (!p) return;
    await onAddPerson(slot, role, p);
    setSelectedPersonId("");
  }

  async function handleAddFree() {
    const ok = await onAddFreeName(slot, role, freeName);
    if (ok) {
      setFreeName("");
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4">
      <div className="flex items-start justify-between gap-3">
        <h4 className="text-base font-semibold">
          {formatTime(slot.start)}〜{formatTime(slot.end)} ／ {role}
        </h4>
        <button
          type="button"
          onClick={onClose}
          className={smallSecondaryButtonClass}
        >
          閉じる
        </button>
      </div>

      <p className="mt-3 text-sm font-medium text-gray-700">現在の担当者</p>
      {cellShifts.length === 0 ? (
        <p className="mt-1 text-sm text-gray-600">
          まだ誰も入っていません。
        </p>
      ) : (
        <ul className="mt-2 space-y-2">
          {cellShifts.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm"
            >
              <span className={gradeNameClass(s.member_grade)}>
                {s.member_name ?? "未定"}
              </span>
              {s.status === "draft" && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  AI案（下書き）
                </span>
              )}
              <button
                type="button"
                disabled={isWorking}
                onClick={() => onRemoveShift(s)}
                className={`${smallDangerButtonClass} ml-auto`}
              >
                削除
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-4 text-sm font-medium text-gray-700">担当者を追加</p>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <div className="min-w-52 flex-1">
          <label htmlFor="cell_add_person" className={labelClass}>
            参加者から選ぶ
          </label>
          <select
            id="cell_add_person"
            value={selectedPersonId}
            onChange={(e) => setSelectedPersonId(e.target.value)}
            className={inputClass}
          >
            <option value="">選択してください</option>
            {fitting.length > 0 && (
              <optgroup label="参加条件に合う人">
                {fitting.map((p) => (
                  <option key={p.id} value={p.member_id}>
                    {optionLabel(p)}
                  </option>
                ))}
              </optgroup>
            )}
            {others.length > 0 && (
              <optgroup label="その他の参加者">
                {others.map((p) => (
                  <option key={p.id} value={p.member_id}>
                    {optionLabel(p)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
        <button
          type="button"
          disabled={isWorking || !selectedPersonId}
          onClick={handleAddSelected}
          className={smallPrimaryButtonClass}
        >
          追加
        </button>
      </div>
      {hasNoAvailability && (
        <p className="mt-2 text-xs text-gray-500">
          参加可能時間が未入力の人は、「参加条件に合う人」に含めています。
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-52 flex-1">
          <label htmlFor="cell_add_free" className={labelClass}>
            リストに無い人を名前で追加
          </label>
          <input
            id="cell_add_free"
            type="text"
            value={freeName}
            onChange={(e) => setFreeName(e.target.value)}
            placeholder="名前を入力"
            className={inputClass}
          />
        </div>
        <button
          type="button"
          disabled={isWorking || !freeName.trim()}
          onClick={handleAddFree}
          className={smallSecondaryButtonClass}
        >
          名前で追加
        </button>
      </div>
    </div>
  );
}
