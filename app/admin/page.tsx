"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { formatDateTime, formatTimeRange } from "@/lib/datetime";
import {
  fetchKnownMembers,
  unansweredMembers,
  type KnownMember,
} from "@/lib/members";
import { fetchAdminIds, isAdminId } from "@/lib/admin";
import { gradeLabel, gradeNameClass } from "@/lib/grade";
import {
  deleteAccount,
  fetchAllAccounts,
  type Account,
  type UnregisteredRecordId,
} from "@/lib/accounts";

type Member = {
  id: string;
  name: string;
};

type AdminRow = {
  member_id: string;
  member_name: string | null;
  created_at: string;
};

type EventRow = {
  id: number;
  title: string;
  start_at: string | null;
  end_at: string | null;
};

type ParticipationRow = {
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

type ShiftRow = {
  id: number;
  event_id: number;
  role: string;
  start_at: string;
  end_at: string;
  member_id: string | null;
  member_name: string | null;
  // 担当者の回生（手順38）。phase7.sql 実行前の行には項目自体が無いので任意。
  member_grade?: number | null;
  status: string;
  created_at: string;
};

// このページの開き方の状態：
//   loading    … ログイン状態と管理者かどうかを確認中
//   no-member  … 未ログイン（誰でも中身は見せない）
//   not-admin  … ログイン中だが管理者ではない（中身は見せない）
//   admin      … 管理者（今までどおり全部見せる＋管理者の管理）
type Gate = "loading" | "no-member" | "not-admin" | "admin";

// 管理者ページ（手順37でクライアント部品に変更）。
// 以前はサーバー側で動く部品で、誰でも閲覧できる注意書きを出していた。
// 今回の変更で「ログインした管理者だけが見られる」ページにする。
// 簡易ログインの情報はブラウザの localStorage にしか無いため、
// サーバー側では「誰が開いたか」を知ることができない。だから、この
// ページはブラウザ側で動く部品に作り替えて、最初に localStorage の
// 会員と admins テーブルを照合し、管理者でなければイベント等の
// データ自体を読み込まない（＝見せない）ようにしている。
// なお、これは画面側の制限で、データベース側はこれまでどおり
// 誰でも読み書きできる設定のまま（簡易ログインは本人確認ではないため）。
export default function AdminPage() {
  const [gate, setGate] = useState<Gate>("loading");
  // ログイン中の会員（localStorage から読み取る。未ログインなら null）
  const [member, setMember] = useState<Member | null>(null);
  // 管理者の行の一覧（「管理者の管理」用）
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [adminMessage, setAdminMessage] = useState("");
  const [isAddingAdmin, setIsAddingAdmin] = useState(false);
  // イベント・参加者・シフト・会員全体（管理者のときだけ読み込む）
  const [events, setEvents] = useState<EventRow[]>([]);
  const [participations, setParticipations] = useState<ParticipationRow[]>([]);
  const [shifts, setShifts] = useState<ShiftRow[]>([]);
  const [universe, setUniverse] = useState<KnownMember[]>([]);
  // 会員全体（members）の取得に失敗したときの表示（手順48）
  const [universeError, setUniverseError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [participationsError, setParticipationsError] = useState("");
  const [shiftsError, setShiftsError] = useState("");
  const [isDataLoading, setIsDataLoading] = useState(true);
  // 登録アカウント一覧（手順42・47。管理者のときだけ読み込む）
  const [accounts, setAccounts] = useState<Account[]>([]);
  // 記録だけに残っている未登録のID（手順47。本体の一覧の下に別枠表示）
  const [unregisteredIds, setUnregisteredIds] = useState<
    UnregisteredRecordId[]
  >([]);
  const [accountsError, setAccountsError] = useState("");
  const [accountMessage, setAccountMessage] = useState("");
  const [accountError, setAccountError] = useState("");
  const [deletingAccountId, setDeletingAccountId] = useState<string | null>(
    null
  );

  async function loadAdmins() {
    const { data, error } = await supabase
      .from("admins")
      .select("*")
      .order("created_at", { ascending: true });
    if (error) {
      setAdminMessage(
        `管理者一覧の取得に失敗しました：${error.message}（supabase/phase6.sql を実行済みか確認してください）`
      );
      return;
    }
    setAdmins((data ?? []) as AdminRow[]);
  }

  async function loadData() {
    const { data: eventRows, error: eventsError } = await supabase
      .from("events")
      .select("*")
      .order("start_at", { ascending: true });
    if (eventsError) {
      setLoadError(eventsError.message);
      setIsDataLoading(false);
      return;
    }
    setEvents((eventRows ?? []) as EventRow[]);

    const { data: participationRows, error: partError } = await supabase
      .from("participations")
      .select("*")
      .order("created_at", { ascending: true });
    if (partError) {
      setParticipationsError(partError.message);
    } else {
      setParticipations((participationRows ?? []) as ParticipationRow[]);
    }

    // 未回答者を数えるための「登録されている会員全体」（手順48）。
    // 組み立て方は lib/members.ts を参照（土台は members テーブル）。
    // 取得に失敗したら、記録ベースの組み立てには戻さず画面に表示する。
    const universeResult = await fetchKnownMembers(supabase);
    setUniverse(universeResult.members);
    if (universeResult.error) {
      setUniverseError(
        `会員アカウント（members）の取得に失敗しました：${universeResult.error}（supabase/phase9.sql を実行済みか確認してください）`
      );
    }

    // 登録アカウント一覧（手順47）。組み立て方は lib/accounts.ts を参照
    // （土台は members テーブル。記録だけに残っている未登録のIDは
    //  別枠で受け取る）。
    const accountsResult = await fetchAllAccounts(supabase);
    setAccounts(accountsResult.accounts);
    setUnregisteredIds(accountsResult.unregisteredIds);
    if (accountsResult.membersError) {
      setAccountsError(
        `会員アカウント（members）の取得に失敗しました：${accountsResult.membersError}（supabase/phase9.sql を実行済みか確認してください）`
      );
    }

    // シフトも取ってくる（手順21）
    const { data: shiftRows, error: shiftError } = await supabase
      .from("shifts")
      .select("*")
      .order("start_at", { ascending: true });
    if (shiftError) {
      setShiftsError(shiftError.message);
    } else {
      setShifts((shiftRows ?? []) as ShiftRow[]);
    }
    setIsDataLoading(false);
  }

  useEffect(() => {
    (async () => {
      const saved = localStorage.getItem("circle-manager-member");
      let current: Member | null = null;
      if (saved) {
        try {
          current = JSON.parse(saved) as Member;
        } catch {
          current = null;
        }
      }
      setMember(current);
      if (!current) {
        setGate("no-member");
        return;
      }
      const ids = await fetchAdminIds(supabase);
      if (!isAdminId(current.id, ids)) {
        setGate("not-admin");
        return;
      }
      setGate("admin");
      await loadAdmins();
      await loadData();
    })();
  }, []);

  async function handleAddAdmin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const memberId = String(formData.get("admin_member_id") ?? "").trim();
    const memberName = String(formData.get("admin_member_name") ?? "").trim();
    if (!memberId) return;
    setAdminMessage("");
    setIsAddingAdmin(true);

    const { error } = await supabase.from("admins").insert({
      member_id: memberId,
      member_name: memberName ? memberName : null,
    });

    if (error) {
      setAdminMessage(
        error.code === "23505"
          ? `会員ID「${memberId}」はすでに管理者として登録されています。`
          : `管理者の追加に失敗しました：${error.message}`
      );
      setIsAddingAdmin(false);
      return;
    }

    form.reset();
    setIsAddingAdmin(false);
    await loadAdmins();
  }

  async function handleRemoveAdmin(row: AdminRow) {
    const isSelf = member != null && row.member_id === member.id;
    const label = row.member_name ?? row.member_id;
    // 自分自身を外す場合は、このページを開けなくなることを強めに警告する
    if (
      !window.confirm(
        isSelf
          ? `自分自身（${label}）を管理者から外します。外すと、このページを開けなくなります。本当に外しますか？`
          : `${label}を管理者から外しますか？`
      )
    ) {
      return;
    }
    setAdminMessage("");

    const { error } = await supabase
      .from("admins")
      .delete()
      .eq("member_id", row.member_id);

    if (error) {
      setAdminMessage(`管理者の削除に失敗しました：${error.message}`);
      return;
    }

    await loadAdmins();
    const ids = await fetchAdminIds(supabase);
    // 自分を外した場合は、その場で「管理者ではない」表示に切り替える
    if (member && !isAdminId(member.id, ids)) {
      setGate("not-admin");
    }
  }

  // アカウントの削除（手順42）。実際の処理は lib/accounts.ts の
  // deleteAccount が段階ごとに行い、途中で失敗したら「どの段階で
  // 失敗したか」を返す。ここでは確認ダイアログと結果表示だけを行う。
  // 自分自身のアカウントは、確認以前にここではじく（ボタンも出さない）。
  async function handleDeleteAccount(account: Account) {
    if (member != null && account.id === member.id) {
      return;
    }
    if (
      !window.confirm(
        `アカウント「${account.name}（会員ID：${account.id}）」を削除します。\n\n` +
          `・参加登録と出席記録は削除されます\n` +
          `・シフトは担当者が「未定」に戻ります（シフト自体は残ります）\n` +
          `・この人が作成したイベント・議事録・出席の会は「作成者なし」になります\n` +
          `・管理者の場合は、管理者権限も外れます\n` +
          `・会員アカウントも削除され、そのIDではログインできなくなります（登録し直すことはできます）\n\n` +
          `この操作は元に戻せません。本当に削除しますか？`
      )
    ) {
      return;
    }
    setAccountMessage("");
    setAccountError("");
    setDeletingAccountId(account.id);

    const result = await deleteAccount(supabase, account.id);

    setDeletingAccountId(null);
    if (!result.ok) {
      setAccountError(
        `アカウントの削除に失敗しました：「${result.step}」の段階でエラーが発生しました（${result.message}）。それより前の段階の処理は完了している場合があります。`
      );
      // 途中まで進んだ状態をそのまま見せるため、一覧は読み直す
      await loadAdmins();
      await loadData();
      return;
    }

    setAccountMessage(`アカウント「${account.name}」を削除しました。`);
    await loadAdmins();
    await loadData();
  }

  if (gate === "loading") {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">管理者：参加者・シフト確認</h1>
        <p className="mt-4 text-gray-600">読み込み中...</p>
      </main>
    );
  }

  if (gate === "no-member") {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">管理者：参加者・シフト確認</h1>
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          管理者ページはログインした管理者のみ閲覧できます。
        </p>
        <p className="mt-6">
          <Link href="/login" className="text-blue-600 hover:underline">
            ログインする
          </Link>
        </p>
      </main>
    );
  }

  if (gate === "not-admin") {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-bold md:text-3xl">管理者：参加者・シフト確認</h1>
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
          管理者のみ閲覧できます（ログイン中：{member?.name}）
        </p>
        <p className="mt-6">
          <Link href="/" className="text-blue-600 hover:underline">
            一覧に戻る
          </Link>
        </p>
      </main>
    );
  }

  // イベントごとに、参加者をグループ分けする
  const byEvent = new Map<number, ParticipationRow[]>();
  participations.forEach((p) => {
    const list = byEvent.get(p.event_id) ?? [];
    list.push(p);
    byEvent.set(p.event_id, list);
  });

  // イベントごとに、シフトをグループ分けする
  const shiftsByEvent = new Map<number, ShiftRow[]>();
  shifts.forEach((s) => {
    const list = shiftsByEvent.get(s.event_id) ?? [];
    list.push(s);
    shiftsByEvent.set(s.event_id, list);
  });

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <h1 className="text-2xl font-bold md:text-3xl">管理者：参加者・シフト確認</h1>
      <p className="mt-4 text-sm text-gray-600">
        ログイン中：{member?.name}（管理者）
      </p>

      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">管理者の管理</h2>
        <p className="mt-2 text-sm text-gray-600">
          管理者は、このページの閲覧のほか、他人のイベントの編集・削除と、他人の議事録の削除ができます。
        </p>
        {admins.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            管理者が登録されていません。
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {admins.map((row) => (
              <li
                key={row.member_id}
                className="flex flex-wrap items-center gap-3 rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-sm"
              >
                <span className="font-medium text-gray-800">
                  {row.member_name ?? row.member_id}
                </span>
                <span className="text-gray-500">会員ID：{row.member_id}</span>
                {member != null && row.member_id === member.id && (
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700">
                    自分
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleRemoveAdmin(row)}
                  className="ml-auto rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                >
                  削除
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          onSubmit={handleAddAdmin}
          className="mt-4 flex flex-wrap items-end gap-3"
        >
          <div>
            <label
              htmlFor="admin_member_id"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              会員ID
            </label>
            <input
              id="admin_member_id"
              name="admin_member_id"
              type="text"
              required
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
          </div>
          <div>
            <label
              htmlFor="admin_member_name"
              className="mb-1 block text-sm font-medium text-gray-700"
            >
              名前（任意）
            </label>
            <input
              id="admin_member_name"
              name="admin_member_name"
              type="text"
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
          </div>
          <button
            type="submit"
            disabled={isAddingAdmin}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {isAddingAdmin ? "追加中..." : "管理者を追加"}
          </button>
        </form>
        {adminMessage && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {adminMessage}
          </p>
        )}
      </section>

      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold">登録アカウント一覧（管理者用）</h2>
        <p className="mt-2 text-sm text-gray-600">
          この一覧は、会員アカウント（members
          テーブル）に登録されている全員です。名前と回生は登録された内容を表示し、参加登録数と出席数は記録から数えています。記録が1件もない人も表示されます。名前や回生の変更は、本人がヘッダーのログイン中表示から行います。シフトに名前の手入力だけで入った人（会員IDがない担当者）は、アカウントではないので表示されません。
        </p>
        {accountsError && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {accountsError}
          </p>
        )}
        {accounts.length === 0 ? (
          <p className="mt-3 text-sm text-gray-600">
            登録アカウントはありません。
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-3 py-2 font-medium text-gray-600">名前</th>
                  <th className="px-3 py-2 font-medium text-gray-600">会員ID</th>
                  <th className="px-3 py-2 font-medium text-gray-600">回生</th>
                  <th className="px-3 py-2 font-medium text-gray-600">参加登録数</th>
                  <th className="px-3 py-2 font-medium text-gray-600">出席数</th>
                  <th className="px-3 py-2 font-medium text-gray-600">操作</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => {
                  const isSelf = member != null && account.id === member.id;
                  return (
                    <tr key={account.id}>
                      <td className="border-t border-gray-100 px-3 py-2">
                        <span className={gradeNameClass(account.grade)}>
                          {account.name}
                        </span>
                        {account.isAdmin && (
                          <span className="ml-2 rounded-full bg-purple-100 px-2 py-0.5 text-xs text-purple-700">
                            管理者
                          </span>
                        )}
                        {isSelf && (
                          <span className="ml-2 rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700">
                            自分
                          </span>
                        )}
                      </td>
                      {/* 会員IDの列は、この管理者ページ（管理者だけが
                          見られる場所）に限って表示する（手順38） */}
                      <td className="border-t border-gray-100 px-3 py-2">
                        {account.id}
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {gradeLabel(account.grade) || "不明"}
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {account.participationCount}件
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {account.attendanceCount}件
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {isSelf ? (
                          <span className="text-xs text-gray-500">
                            自分自身は削除できません
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(account)}
                            disabled={deletingAccountId === account.id}
                            className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                          >
                            {deletingAccountId === account.id
                              ? "削除中..."
                              : "削除"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {unregisteredIds.length > 0 && (
          <div className="mt-5 border-t border-gray-100 pt-4">
            <h3 className="text-sm font-semibold">
              記録だけに残っている未登録のID
            </h3>
            <p className="mt-1 text-sm text-gray-600">
              次の会員IDは、記録には残っていますが、会員アカウント（members）には登録されていません（手順46の自動取り込みから漏れたものなど）。アカウントではないので、削除ボタンはありません。本人が同じ会員IDでアカウント登録をすれば、そのまま正式なアカウントになり、過去の記録ともつながります。
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-2 font-medium text-gray-600">会員ID</th>
                    <th className="px-3 py-2 font-medium text-gray-600">
                      名前（記録上のもの）
                    </th>
                    <th className="px-3 py-2 font-medium text-gray-600">
                      現れた記録
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {unregisteredIds.map((entry) => (
                    <tr key={entry.id}>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {entry.id}
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {entry.name ?? "（名前の記録なし）"}
                      </td>
                      <td className="border-t border-gray-100 px-3 py-2">
                        {entry.sources.join("、")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {accountMessage && (
          <p className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
            {accountMessage}
          </p>
        )}
        {accountError && (
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {accountError}
          </p>
        )}
      </section>

      {loadError && (
        <>
          <h2 className="mt-8 text-lg font-semibold">Supabase接続エラー</h2>
          <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {loadError}
          </p>
        </>
      )}
      {participationsError && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          参加者一覧の取得に失敗しました：{participationsError}
          （supabase/participations.sql を実行済みか確認してください）
        </p>
      )}
      {shiftsError && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          シフト一覧の取得に失敗しました：{shiftsError}
          （supabase/phase2.sql を実行済みか確認してください）
        </p>
      )}
      {universeError && (
        <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          未回答者は正しく数えられません：{universeError}
        </p>
      )}

      {isDataLoading ? (
        <p className="mt-6 text-gray-600">読み込み中...</p>
      ) : (
        <div className="mt-6 space-y-6">
          {!loadError &&
            (events.length === 0 ? (
              <p className="text-gray-600">現在、登録されているイベントはありません。</p>
            ) : (
              events.map((event) => {
                const list = byEvent.get(event.id) ?? [];
                return (
                  <article
                    key={event.id}
                    className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
                  >
                    <h2 className="text-lg font-semibold">
                      <Link
                        href={`/events/${event.id}`}
                        className="text-blue-600 hover:underline"
                      >
                        {event.title}
                      </Link>
                    </h2>
                    <p className="mt-2 text-sm text-gray-600">
                      開始：{formatDateTime(event.start_at)}
                    </p>
                    <p className="text-sm text-gray-600">
                      終了：{formatDateTime(event.end_at)}
                    </p>
                    <p className="mt-3 font-semibold">参加者数：{list.length}人</p>
                    {list.length === 0 ? (
                      <p className="mt-2 text-sm text-gray-600">
                        まだ参加登録はありません。
                      </p>
                    ) : (
                      <div className="mt-3 overflow-x-auto">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-gray-50">
                            <tr>
                              <th className="px-3 py-2 font-medium text-gray-600">名前</th>
                              <th className="px-3 py-2 font-medium text-gray-600">会員ID</th>
                              <th className="px-3 py-2 font-medium text-gray-600">参加可能時間</th>
                              <th className="px-3 py-2 font-medium text-gray-600">希望する役割</th>
                            </tr>
                          </thead>
                          <tbody>
                            {list.map((p) => (
                              <tr key={p.id}>
                                <td className="border-t border-gray-100 px-3 py-2">
                                  <span className={gradeNameClass(p.member_grade)}>
                                    {p.member_name}
                                  </span>
                                </td>
                                {/* 会員IDの列は、この管理者ページ（管理者だけが
                                    見られる場所）に限って残す（手順38） */}
                                <td className="border-t border-gray-100 px-3 py-2">{p.member_id}</td>
                                <td className="border-t border-gray-100 px-3 py-2">
                                  {formatTimeRange(p.available_start, p.available_end)}
                                </td>
                                <td className="border-t border-gray-100 px-3 py-2">
                                  {p.role ?? "未設定"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {(() => {
                      const unanswered = unansweredMembers(
                        universe,
                        list.map((p) => p.member_id)
                      );
                      return (
                        <>
                          <p className="mt-4 font-semibold">
                            未回答者（{unanswered.length}人）
                          </p>
                          {unanswered.length === 0 ? (
                            <p className="mt-2 text-sm text-gray-600">
                              全員回答済みです。
                            </p>
                          ) : (
                            <p className="mt-2 text-sm text-gray-600">
                              {unanswered.map((m, i) => (
                                <span key={m.id}>
                                  {i > 0 && "、"}
                                  <span className={gradeNameClass(m.grade)}>
                                    {m.name}
                                  </span>
                                </span>
                              ))}
                            </p>
                          )}
                        </>
                      );
                    })()}
                    {(() => {
                      const shiftList = shiftsByEvent.get(event.id) ?? [];
                      return (
                        <>
                          <p className="mt-4 font-semibold">
                            シフト（{shiftList.length}件）
                          </p>
                          {shiftList.length === 0 ? (
                            <p className="mt-2 text-sm text-gray-600">
                              まだシフトはありません。
                            </p>
                          ) : (
                            <ul className="mt-2 space-y-1 text-sm text-gray-600">
                              {shiftList.map((s) => (
                                <li key={s.id}>
                                  {s.role}：{formatTimeRange(s.start_at, s.end_at)}／担当：
                                  <span className={gradeNameClass(s.member_grade)}>
                                    {s.member_name ?? "未定"}
                                  </span>
                                  {s.status === "draft" ? "（AI案・下書き）" : ""}
                                </li>
                              ))}
                            </ul>
                          )}
                        </>
                      );
                    })()}
                  </article>
                );
              })
            ))}
        </div>
      )}

      <p className="mt-8">
        <Link href="/" className="text-blue-600 hover:underline">
          一覧に戻る
        </Link>
      </p>
    </main>
  );
}
