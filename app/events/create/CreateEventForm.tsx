"use client";

/* eslint-disable react-hooks/set-state-in-effect --
   localStorage はブラウザ側でしか読めないため、表示直後（useEffect）に
   読み取って状態へ入れるのがこの処理の役割。また、コピー元のイベントも
   表示直後に読み込んで入力欄へ反映する。そのためこのルールは無効化する。 */
import { FormEvent, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase } from "../../../lib/supabase";
import { localInputToIso } from "../../../lib/datetime";
import ColorPicker from "../ColorPicker";
import RoleCandidatesEditor, {
  type RoleCandidate,
} from "../RoleCandidatesEditor";

type Member = {
  id: string;
  name: string;
};

// 入力欄とラベルの見た目（このページ共通）
const inputClass =
  "w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200";
const labelClass = "mb-1 block text-sm font-medium text-gray-700";

export default function CreateEventForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // 「コピーして新規作成」のときだけ付くパラメータ（手順33）。
  // 例：/events/create?copyFrom=3 → copyFrom は "3"。
  const copyFrom = searchParams.get("copyFrom");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  // ログイン中の会員（localStorage から読み取る。未ログインなら null）
  const [member, setMember] = useState<Member | null>(null);
  // タイトル・内容・場所は、コピー元の値を最初から入れる必要があるため、
  // 入力欄の値そのものを状態として持つ（開始・終了日時はコピーしないので
  // 今までどおりフォームから読み取る）。
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  // 役割の候補（手順30・35）とカレンダーの色（手順31）。フォームの中で
  // 部品とやり取りするため、入力欄の値とは別に状態として持つ。
  const [roles, setRoles] = useState<RoleCandidate[]>([]);
  const [color, setColor] = useState<string | null>(null);
  // コピー元のイベント名（コピーで開いたときだけ入る）
  const [copySourceTitle, setCopySourceTitle] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem("circle-manager-member");
    if (saved) {
      try {
        setMember(JSON.parse(saved) as Member);
      } catch {
        setMember(null);
      }
    }

    // コピー元の指定があれば、そのイベントと役割の候補を読み込んで
    // 入力欄にあらかじめ入れる。開始・終了日時だけはコピーせず空のままにし、
    // 新しいイベントの日時を入力してもらう。
    if (!copyFrom) return;
    (async () => {
      const { data: source, error } = await supabase
        .from("events")
        .select("*")
        .eq("id", copyFrom)
        .single();
      if (error || !source) {
        setMessage(
          `コピー元のイベントが見つかりません：${error ? error.message : "指定されたイベントは存在しません。"}`
        );
        return;
      }
      setTitle((source.title as string) ?? "");
      setDescription((source.description as string) ?? "");
      setLocation((source.location as string) ?? "");
      setColor((source.color as string | null) ?? null);
      setCopySourceTitle((source.title as string) ?? "");

      const { data: roleRows } = await supabase
        .from("event_roles")
        .select("name, required_count")
        .eq("event_id", copyFrom)
        .order("sort_order", { ascending: true });
      setRoles(
        (roleRows ?? []).map((r) => ({
          name: r.name as string,
          requiredCount: (r.required_count as number | null) ?? null,
        }))
      );
    })();
  }, [copyFrom]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setIsSubmitting(true);

    const formData = new FormData(event.currentTarget);
    // datetime-local の文字列はタイムゾーンを持たないため、東京の時刻として
    // 解釈して ISO 文字列（UTC）に直してから保存する（手順40）。
    const startAt = localInputToIso(formData.get("start_at") as string | null);
    const endAt = localInputToIso(formData.get("end_at") as string | null);
    // 作成者：ログイン中ならその会員、未ログインなら下の入力欄の値を使う。
    // コピーの場合も、作成者は「コピーした人」になる（手順27の決まりどおり）。
    const creatorId = member ? member.id : formData.get("creator_member_id");
    const creatorName = member
      ? member.name
      : formData.get("creator_member_name");

    // イベントを登録し、新しく作られたイベントの id を受け取る
    // （役割の候補を「どのイベントの候補か」と結びつけるために必要）。
    const { data: created, error } = await supabase
      .from("events")
      .insert({
        title,
        description: description ? description : null,
        location: location ? location : null,
        start_at: startAt,
        end_at: endAt,
        created_by_member_id: creatorId ? String(creatorId) : null,
        created_by_member_name: creatorName ? String(creatorName) : null,
        color,
      })
      .select("id")
      .single();

    if (error || !created) {
      setMessage(
        `登録に失敗しました：${error ? error.message : "不明なエラー"}`
      );
      setIsSubmitting(false);
      return;
    }

    // 役割の候補があれば、event_roles に登録する（並び順＝入力した順、
    // 必要人数も一緒に保存する）。
    // ここが失敗してもイベント自体は作成済みなので、そのことを正直に伝え、
    // あとで編集画面から候補を登録し直せるようにする。
    if (roles.length > 0) {
      const { error: rolesError } = await supabase.from("event_roles").insert(
        roles.map((role, index) => ({
          event_id: created.id as number,
          name: role.name,
          required_count: role.requiredCount,
          sort_order: index,
        }))
      );
      if (rolesError) {
        setMessage(
          `イベントは作成しましたが、役割の候補の登録に失敗しました：${rolesError.message}（イベントの編集画面から候補を登録し直してください）`
        );
        setIsSubmitting(false);
        return;
      }
    }

    router.push("/");
    router.refresh();
  }

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">イベント作成</h1>
      {copySourceTitle && (
        <p className="mt-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">
          コピー元：{copySourceTitle}
          。日時は新しいイベントのものを入力してください（開始・終了日時はコピーされていません）。
        </p>
      )}
      <form
        onSubmit={handleSubmit}
        className="mt-6 space-y-4 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
      >
        <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-600">
          <p>
            イベントの作成者は記録され、シフトの作成・変更は作成者だけが行えます。
          </p>
          {member ? (
            <p className="mt-1">
              作成者：{member.name}（会員ID：{member.id}）として記録されます。
            </p>
          ) : (
            <div className="mt-3 space-y-4">
              <div>
                <label htmlFor="creator_member_id" className={labelClass}>
                  作成者の会員ID（未ログインのため入力してください）
                </label>
                <input
                  id="creator_member_id"
                  name="creator_member_id"
                  type="text"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="creator_member_name" className={labelClass}>
                  作成者の名前
                </label>
                <input
                  id="creator_member_name"
                  name="creator_member_name"
                  type="text"
                  className={inputClass}
                />
              </div>
            </div>
          )}
        </div>
        <div>
          <label htmlFor="title" className={labelClass}>
            イベント名
          </label>
          <input
            id="title"
            name="title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="description" className={labelClass}>
            イベント内容
          </label>
          <textarea
            id="description"
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="location" className={labelClass}>
            開催場所
          </label>
          <input
            id="location"
            name="location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="start_at" className={labelClass}>
            開始日時
          </label>
          <input
            id="start_at"
            name="start_at"
            type="datetime-local"
            required
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="end_at" className={labelClass}>
            終了日時
          </label>
          <input
            id="end_at"
            name="end_at"
            type="datetime-local"
            required
            className={inputClass}
          />
        </div>
        <ColorPicker value={color} onChange={setColor} />
        <RoleCandidatesEditor roles={roles} onChange={setRoles} />
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
        >
          {isSubmitting ? "登録中..." : "イベントを登録"}
        </button>
        {message && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {message}
          </p>
        )}
      </form>
    </main>
  );
}
