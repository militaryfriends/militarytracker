// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/allergy.ts. 고친 뒤 npm run engine:sync
/**
 * 못 먹는 음식(알레르기 · 제외) — 사용자가 쓴 낱말 + 흔한 것은 그 음식이 든 것까지 넓혀 거른다.
 * 앱(기본 예시 식단) · 서버(AI 식단 · 코치 식단 카드)가 같은 표를 쓴다 — 엔진 복사본으로 서버에 간다(npm run engine:sync).
 * 12/2 검수: 유제품을 제외해도 기본 식단에 그릭요거트 · 프로틴 음료, AI 식단에 버터가 들어갔다.
 */
export const ALLERGY_FAMILY: [RegExp, RegExp][] = [
  [/우유|유제품|유당|락토/, /우유|밀크|요거트|요구르트|치즈|라떼|유청|웨이|카제인|버터|크림|아이스크림|프로틴\s?(쉐이크|파우더|음료|드링크)|그래놀라/],
  [/견과|땅콩|아몬드|호두/, /견과|아몬드|땅콩|호두|캐슈|피스타치오|피넛|잣|그래놀라/],
  [/계란|달걀|난류/, /계란|달걀|메추리알|마요/],
  [/밀|글루텐/, /빵|식빵|면|국수|파스타|라면|우동|시리얼|또띠아|베이글|랩|그래놀라/],
  [/갑각|새우|꽃게/, /새우|게살|꽃게|대게|랍스터|크랩/],
  [/생선|해산물|어패/, /생선|연어|참치|고등어|새우|오징어|조개|굴|회덮밥|초밥/],
  [/콩|대두/, /두부|두유|콩|된장|낫토/],
  [/돼지/, /돼지|삼겹|목살|베이컨|햄|소시지|제육/],
  [/소고기|쇠고기/, /소고기|쇠고기|불고기|스테이크|차돌/],
];

/** 영어로 적은 경우(2026-12-05 다국어 — 한국에 사는 영어 사용자). 영어 식단 · 코치 카드 음식 이름도 거른다 */
export const ALLERGY_FAMILY_EN: [RegExp, RegExp][] = [
  [/dairy|milk|lactose/i, /milk|yogh?urt|cheese|latte|whey|casein|butter|cream|ice cream|protein (shake|powder|drink)|granola|우유|요거트|치즈|버터|유청/],
  [/nut|peanut|almond|walnut/i, /nut|almond|peanut|walnut|cashew|pistachio|pine nut|granola|견과|아몬드|땅콩|호두/],
  [/\beggs?\b/i, /\beggs?\b|mayo|계란|달걀/],
  [/wheat|gluten/i, /bread|toast|noodle|pasta|ramen|ramyeon|udon|cereal|tortilla|bagel|wrap|granola|빵|면|라면/],
  [/shellfish|shrimp|crab|prawn/i, /shrimp|prawn|crab|lobster|새우|게살|꽃게/],
  [/fish|seafood/i, /fish|salmon|tuna|mackerel|shrimp|squid|clam|oyster|sushi|생선|연어|참치/],
  [/\bsoy|soybean/i, /tofu|soy|edamame|doenjang|natto|두부|두유/],
  [/pork/i, /pork|bacon|ham\b|sausage|samgyeopsal|jeyuk|돼지|삼겹|베이컨|햄/],
  [/beef/i, /beef|bulgogi|steak|소고기|불고기/],
];
/**
 * 일본어(2026-12-09) — 일본어로 적었거나, 한국어 칩으로 골랐어도 일본어 식단 · 코치 카드가 나오니
 * 열쇠는 한국어 · 일본어 둘 다 보고, 거르는 쪽은 일본어 음식 이름.
 */
export const ALLERGY_FAMILY_JA: [RegExp, RegExp][] = [
  [/우유|유제품|유당|락토|乳製品|牛乳|乳糖/, /牛乳|ミルク|ヨーグルト|チーズ|ラテ|ホエイ|カゼイン|バター|クリーム|アイス|プロテイン|グラノーラ/],
  [/견과|땅콩|아몬드|호두|ナッツ|ピーナッツ|落花生|アーモンド|くるみ|クルミ/, /ナッツ|アーモンド|ピーナッツ|落花生|くるみ|クルミ|カシュー|ピスタチオ|グラノーラ/],
  [/계란|달걀|난류|卵|たまご|タマゴ/, /卵|たまご|タマゴ|マヨ/],
  [/밀|글루텐|小麦|グルテン/, /パン|トースト|麺|うどん|パスタ|ラーメン|そば|シリアル|トルティーヤ|ベーグル|ラップ|グラノーラ/],
  [/갑각|새우|꽃게|甲殻|えび|エビ|海老|かに|カニ|蟹/, /えび|エビ|海老|かに|カニ|蟹|ロブスター/],
  [/생선|해산물|어패|魚|魚介|海鮮/, /魚|鮭|サーモン|ツナ|まぐろ|マグロ|さば|サバ|えび|エビ|いか|イカ|貝|牡蠣|寿司|刺身/],
  [/콩|대두|大豆/, /豆腐|豆乳|大豆|納豆|味噌|みそ|枝豆/],
  [/돼지|豚/, /豚|ベーコン|ハム|ソーセージ/],
  [/소고기|쇠고기|牛肉/, /牛肉|ステーキ|ビーフ/],
];
const EN_STOP = /^(and|or|no|none|the|a|an|nothing|n\/a)$/i;

/** 사용자가 적은 알레르기 · 제외 글 → 거를 정규식. 없음이면 null */
export function allergyRegex(raw: string | null | undefined): RegExp | null {
  const t = (raw ?? '').trim();
  if (!t || /^(없음|없어요|없다|x|-|none|no|nothing|n\/a|なし|特になし|ありません)$/i.test(t)) return null;
  const words = t.split(/[·,、\/\s]+/).map((w) => w.trim()).filter((w) => w.length >= 1 && w.length <= 10 && !/^(없음|등|및|なし|など)$/.test(w) && !EN_STOP.test(w));
  const parts = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  for (const [key, family] of [...ALLERGY_FAMILY, ...ALLERGY_FAMILY_EN, ...ALLERGY_FAMILY_JA]) if (key.test(t)) parts.push(family.source);
  return parts.length ? new RegExp(parts.join('|'), 'i') : null;
}

/** "A + B + C" 메뉴에서 못 먹는 것이 든 항목을 뺀다. 남은 게 없으면 '' */
export function dropFromMenu(menu: string, re: RegExp | null): string {
  if (!re) return menu;
  const parts = menu.split(/\s*[+,]\s*/).map((x) => x.trim()).filter(Boolean);
  return parts.filter((x) => !re.test(x)).join(' + ');
}
