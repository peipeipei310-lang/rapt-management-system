// 時間帯を「区間（セグメント）」に切り分ける共通部品（手順41）。
//
// 手順32の表と手順39の「表で編集」は、行を「(開始, 終了) の組」で
// 作っていました。そのため、10:00–11:00 のシフトと 10:30–11:30 の
// シフトがあると、時間の重なる2行がそのまま並び、時刻表としては
// 分かりにくい表示になっていました。
//
// そこで手順41では、関係するすべての開始・終了の時刻を「境界」として
// 集め、境界から境界までを1行（区間）にする方式に変えました。
// 上の例なら境界は 10:00 / 10:30 / 11:00 / 11:30 で、行は
// 10:00–10:30、10:30–11:00、11:00–11:30 の3行になります。
// 1つのシフトは、自分が覆うすべての区間の行に姿を現します。
//
// このファイルは表示部品（ShiftsSection と ShiftGridEditor）の両方から
// 使うため、lib に置いています。データベースや画面には触らない、
// 時刻の計算だけの部品です。

// 開始と終了を持つ範囲。シフト（start_at / end_at を写したもの）と
// 時間枠（start / end）の両方を、この形にそろえて渡す。
export type TimeRange = {
  start: string;
  end: string;
};

// 区間1つ分。範囲と同じ形なので、そのまま TimeRange として扱える。
export type Segment = TimeRange;

function msOf(value: string): number {
  return new Date(value).getTime();
}

// 区間を一意に指すキー（開始・終了のミリ秒を並べた文字列）。
export function segmentKey(segment: Segment): string {
  return `${msOf(segment.start)}|${msOf(segment.end)}`;
}

// 範囲の一覧から、境界で切り分けた区間の一覧を作る。
// やり方：
//   1. すべての範囲の開始・終了の瞬間を集め、重複を取り除いて時刻順に並べる
//   2. 隣り合う境界同士の組 [境界i, 境界i+1) が1つの区間になる
// 解釈できない日時を含む範囲は無視する。長さ0の区間は作らない
// （境界は重複を取り除いてあるので、隣同士が同じ時刻になることはない）。
export function buildSegments(ranges: TimeRange[]): Segment[] {
  const boundaryMs = new Set<number>();
  for (const r of ranges) {
    const startMs = msOf(r.start);
    const endMs = msOf(r.end);
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) continue;
    boundaryMs.add(startMs);
    boundaryMs.add(endMs);
  }
  const sorted = [...boundaryMs].sort((a, b) => a - b);
  const segments: Segment[] = [];
  for (let i = 0; i + 1 < sorted.length; i++) {
    if (sorted[i] === sorted[i + 1]) continue;
    segments.push({
      start: new Date(sorted[i]).toISOString(),
      end: new Date(sorted[i + 1]).toISOString(),
    });
  }
  return segments;
}

// 範囲が区間をまるごと覆っているかどうか。
// 区間の開始ちょうどに始まり、区間の終了ちょうどに終わる範囲も「覆う」
// （境界は範囲の開始・終了から作られているため、覆う範囲とは境界が一致する）。
export function coversSegment(range: TimeRange, segment: Segment): boolean {
  return (
    msOf(range.start) <= msOf(segment.start) &&
    msOf(range.end) >= msOf(segment.end)
  );
}
