// 「回生（学年）」に関する共通部品（手順38）。
//
// 回生は、簡易ログインのときに選ぶ 1回生・2回生・3回生 のことで、
// データベースには整数（1・2・3）で保存します。回生が分からない記録
// （昔の記録や、ログインせずに入力された記録）では null になり、
// このファイルでは「不明」として扱います。
//
// 使い方：名前を表示するときは、次のように名前を span で囲み、
// gradeNameClass で得たクラスを付けます。
//   <span className={gradeNameClass(member.grade)}>{member.name}</span>
// こうすると、3回生は赤、2回生は緑、1回生は青で名前が表示され、
// 回生が不明な人は今までどおりの色（既定の文字色）になります。

// 回生の数字を「3回生」のような表示用の文字列にする。
// 不明（null・未定義・1〜3以外）のときは空文字を返す。
export function gradeLabel(grade: number | null | undefined): string {
  if (grade === 1 || grade === 2 || grade === 3) {
    return `${grade}回生`;
  }
  return "";
}

// 回生ごとに決めた「名前の文字色」の Tailwind クラスを返す。
//   3回生：赤（text-red-600）
//   2回生：緑（text-green-600）
//   1回生：青（text-blue-600）
//   不明 ：空文字（＝親要素の色のまま、今までどおりの表示）
export function gradeNameClass(grade: number | null | undefined): string {
  switch (grade) {
    case 3:
      return "text-red-600";
    case 2:
      return "text-green-600";
    case 1:
      return "text-blue-600";
    default:
      return "";
  }
}

// 並び替え用の比較関数（Array.sort に渡して使う）。
// 「回生が大きい順（3回生→2回生→1回生）」に並べ、回生が不明な人は
// 最後に回し、同じ回生どうしでは名前順にする。
// a と b は、回生（grade）と名前（name）を持つオブジェクト。
export function compareGradeDesc(
  a: { grade?: number | null; name: string },
  b: { grade?: number | null; name: string }
): number {
  // 不明（null・未定義）は 0 として扱うと、1〜3 のどれよりも後ろになる
  const ga = a.grade ?? 0;
  const gb = b.grade ?? 0;
  if (ga !== gb) {
    return gb - ga;
  }
  return a.name.localeCompare(b.name, "ja");
}
