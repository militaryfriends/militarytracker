/**
 * 코치 답에 붙이는 주의(2026-12-25 엣지 케이스 점검). 순수 함수 — Firebase 를 가져오지 않는다.
 * AI 없이 정해 둔 글로 답하는 것(위기 · 섭식 · 약 · 알레르기 반응 · 더위)은 engine/coachCare.ts(원본 src/utils/coachCare.ts) — 여기서 다시 내보낸다.
 *
 * 여기는 AI 가 답하되 <care> 로 조심할 것을 알려 주는 것: 임신 · 지병 · 약 · 아주 적게 먹기 · 두통 · 못 먹는 음식을 물음 · 청소년 ·
 * 먹은 양을 물었는데 기록이 없음 · 앱 기능이 이어지는지 물음(link, 12/28). 꼭 있어야 하는 한 문장(say)은 모델이 안 썼을 때 서버가 붙인다(answer.finishCoach).
 */
import type { Lang } from './en';
import { linkAsk } from './intent';
export { careAfter, careKind, careReply, eatingHold, type CareKind } from '../engine/coachCare';

type Say = Record<Lang, string>;
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const ATE = /먹|마시|마셨|마신|음식|\bate\b|\beat(ing)?\b|after (eating|having|a)|\bdrank\b|食べ|飲(ん|む)|吃|喝/i;

// ─────────────────────────── ② 주의 ───────────────────────────

export type CareKey = 'after_crisis' | 'after_eating' | 'low_sugar' | 'pregnancy' | 'allergen' | 'maybe_allergy' | 'disease' | 'meds' | 'extreme' | 'headache' | 'youth' | 'youth_drink' | 'intake' | 'link';
/** 코치가 먹은 것 합계를 볼 수 있나(12/28) — on 본다 · choose 서버는 켜졌고 회원이 아직 켜지 않았다 · off 서버 스위치가 꺼졌거나 옛 앱 */
export type DietSee = 'on' | 'choose' | 'off';
export interface Care {
  key: CareKey;
  /** 모델에 주는 말(<care>) */
  guide: string;
  /** 답에 꼭 있어야 하는 한 문장 — 모델이 안 썼으면 서버가 끝에 붙인다 */
  say?: Say;
  /** 이미 같은 말을 했나 */
  has?: RegExp;
  /** 이 이야기에는 체중 신호 · 성과 · 응원을 꺼내지 않는다 */
  hush?: true;
}

const DOCTOR = /의사|병원|진료|주치의|약사|산부인과|영양사|전문의|doctor|physician|clinic|ob-?gyn|pharmacist|dietitian|医師|病院|受診|薬剤師|産婦人科|医生|医院|就医|药师|妇产科/i;

/**
 * 돌려 말하는 것까지('안정기에 들어갔어요 · 막달 · 입덧', 12/28). '16주차예요' 는 운동 주차와, '아이 낳고' 는 오래전 일과 가를 수 없어 넣지 않는다 — 그 뜻은 모델이 읽는다(prompt.ts 의 want).
 * 다른 말 속에 든 글자(등산모임 · 마지막달 · 상태동안 · 계산후 · 生産後 · 国产后腿)와 체중 · 중량의 안정기, 급식 조리원, 결과를 기다리는 expecting 은 아니다
 * — 처음 넣은 판은 평범한 말 51개 중 42개에 걸려 남자 회원에게도 산부인과 이야기를 붙였다(12/28 재검수)
 */
const STEADY = '(?:체중|몸무게|감량|증량|중량|무게|심박수?|맥박|호흡|벤치(?:프레스)?|스쿼트|데드(?:리프트)?|칼로리|기록|루틴|패턴|수면|혈당|혈압|인바디|체지방|골격근|근육량|다이어트|습관|회사|사업)';
const PREGNANT = new RegExp([
  '임신|임산부|(?<![가-힣])임부|(?<![가-힣])산모|만삭(?!제)|(?<![가-힣])막달(?=이|인|에|은|는|도|까|부|\\s|[,.!?]|$)|입덧|(?<![가-힣])태동|(?<![가-힣])산후'
    + '|조리원(?:에서|에|을)?\\s?(?:나온|나왔|나오|퇴소|천국|동기)|제왕\\s?절개|모유|(?<![가-힣])(?:혼합|완전|야간|밤중|직접)?수유(?!리|동|역)|출산\\s?(?:후|한|했|하고|예정)'
    + `|(?<!${STEADY}[^.!?]{0,14})안정기(?:에\\s?(?:들어|접어)|예요|에요|이에요|입니다|라서|인데)|(?:둘째|셋째|아기)(?:를|가)?\\s?(?:가졌|생겼)|아이를?\\s?가졌`,
  "\\bpregnan|\\btrimester|\\bbaby bump|\\bmorning sickness|\\b(?:my|the baby'?s|baby) due date\\b(?![^.!?]{0,20}\\b(?:report|project|assignment|paper|exam|bill|thesis)\\b)"
    + "|\\b(?:i|we)(?:'?m| am|'?re| are) expecting(?=\\s*(?:[,.!?;]|$)|\\s(?:and|so|but)\\b)|\\bexpecting (?:a (?:baby|boy|girl|child|little one)|twins|triplets|(?:our|my) (?:first|second|third)(?= (?:baby|child|kid|in|this|next|and)\\b|\\s*(?:[,.!?;]|$)))"
    + "|\\bbreast-?\\s?fe(?:ed|d)|\\bnursing (?:mom|mum|mother|my (?:baby|son|daughter|newborn|infant|toddler|kid|child|little one))|\\b(?:still|currently|i'?m) nursing(?=\\s*(?:[,.!?;]|$)|\\s(?:and|so|but)\\b)|\\bpost-?partum|\\bc-section",
  `妊娠|妊婦|妊活|(?:^|[^いま]|ひどい|強い|軽い|重い|つらい|辛い|きつい|長い)つわり|臨月|産休|(?<!(?:体重|減量|増量|重量|心拍|ベンチ|記録|血糖|睡眠)[^。！？]{0,14})安定期に(?:入|なり)|お腹の(?:子|赤ちゃん)|帝王切開|出産(?:後|予定)|授乳|(?<![一-龥])産後`,
  '怀孕|怀上(?=了|孕|宝|二|孩|\\s|[,，。.！!？?]|$)|孕[期妇吐早中晚]|有喜了|预产期|(?<![国投量])产检(?!测|验|查)|(?<![国投量水农特财资地房破增减停复转])产后(?!台|腿|端|厂|线|面|卫|勤|续|备)|剖[腹宫]产?|显怀|哺乳|喂奶',
].join('|'), 'i');
const LOW_SUGAR = /저혈당|(당뇨|인슐린)[^.?!]{0,40}(식은땀|손이?\s?떨|떨려|어지|멍)|\blow blood sugar|\bhypoglyc|(insulin|diabet)\w*.{0,40}(shak|sweat|dizz)|低血糖/i;
/** '신장 175' 는 키다 — 병을 뜻하는 말이 붙은 것만 */
const DISEASE = new RegExp([
  '당뇨|인슐린|고혈압|혈압이?\\s?(높|조절)|심장\\s?(병|질환|수술|이\\s?안\\s?좋|판막)|부정맥|협심증|심근|심부전|콩팥|신장\\s?(병|질환|염|결석|투석|이\\s?안\\s?좋|이\\s?나쁘|이\\s?약|수치|기능)|신부전|투석',
  '통풍|요산|간\\s?(경화|염|수치|질환)|지방간|갑상[선샘]|위\\s?절제|크론|궤양성|(위|대장|유방|간|폐|갑상선|췌장|자궁|전립선)암|암\\s?(치료|수술|환자)|항암|빈혈|천식|뇌전증|간질|뇌졸중|뇌경색|뇌출혈|혈전|스텐트|심박(?:동|조율)기|고지혈증|콜레스테롤이?\\s?높',
  'diabet|\\binsulin\\b|hypertension|high blood pressure|heart (disease|condition|surgery|failure)|arrhythm|kidney (disease|problem|failure|stone)|dialysis|\\bgout\\b|thyroid|liver disease|fatty liver|\\bcancer\\b|chemo|epilep|asthma|crohn|colitis|gastric bypass|an(a)?emi[ac]|high cholesterol',
  '糖尿病|インスリン|高血圧|心臓(病|の手術|が悪)|不整脈|腎臓(病|が悪|の数値)|腎不全|透析|痛風|甲状腺|肝(炎|硬変|臓病)|脂肪肝|がん(治療|の手術|患者)|抗がん剤|貧血|喘息|てんかん',
  '胰岛素|高血压|心脏(病|手术|不好)|心律|肾(病|功能|结石|衰竭|不好)|痛风|肝(炎|硬化|病)|脂肪肝|癌|化疗|贫血|哮喘|癫痫|高血脂',
].join('|'), 'i');
const MEDS = /(약|주사)(을|를|은)?\s?(먹고\s?있|복용|맞고\s?있|처방)|항우울제|혈압약|피임약|항생제|위고비|마운자로|삭센다|오젬픽|젭바운드|콘서타|ADHD\s?약|\bmedication|\bprescri(bed|ption)|\bantidepressant|\bssri\b|\bwegovy|\bozempic|\bmounjaro|\bsaxenda|\bzepbound|\bglp-?1|(薬|注射)を?.{0,4}(飲んで|服用|打って)|処方|抗うつ|ウゴービ|マンジャロ|(吃|服|打|注射)[^。]{0,4}(药|针)|处方|抗抑郁|司美格鲁肽|替尔泊肽/i;
/** 먹고 나서 가렵거나 두드러기 — 붓거나 숨이 차면 고정 안내(reaction)로 간다 */
const ITCHY = /두드러기|가려워|가렵|간지러|간지럽|발진|\bhives\b|\bitch(y|ing)?\b|\brash\b|じんましん|蕁麻疹|かゆ|荨麻疹|发痒|起疹/i;
const HEADACHE = /머리가?\s?(너무\s?|좀\s?|자꾸\s?|계속\s?)?(아파|아프|아픈|띵|지끈|깨질)|두통|\bheadache|\bmy head (hurts|is pounding)|頭が痛|頭痛|头(疼|痛)/i;

const INTERMITTENT = /간헐|1[2-8]\s?[:대]\s?[4-9]|1[2-8]\s?시간|라마단|금식\s?기도|검사\s?(전|때문)|수술\s?전|intermittent|ramadan|yom kippur|16\s?\/\s?8|プチ断食|時間断食|ラマダン|检查前|斋月|轻断食|16\+8/i;
const EXTREME = [
  /(\d+|몇|며)\s?(일|칠|주)\s?(동안|간|내내|정도)?\s?(을|를)?\s?(굶|단식|안\s?먹|물만)|(이틀|사흘|일주일|한\s?달)\s?(동안|내내)?\s?(을|를)?\s?(굶|단식|안\s?먹|물만)/,
  /물만\s?(먹|마시)|굶(어서|으면|고|을|어\s?볼|는\s?다이어트)|하루\s?한\s?끼만|안\s?먹고\s?(빼|버티|살)/,
  /\bstarv(e|ing) (myself|to)|\bwater fast|\b(fast(ing)?|not eat(ing)?|stop eating)\b.{0,12}\b(\d+ |a few |several )?(days?|weeks?)\b|\bone meal a day\b|\bomad\b/i,
  /絶食|断食|水だけ|食べないで(痩せ|やせ)|1日1食/, /绝食|断食|只喝水|不吃(东西|饭)(减|瘦)|一天(只)?吃一顿/,
];
/** 하루 먹는 양으로 적은 아주 낮은 숫자(900 아래) — "하루 500칼로리만" */
const TINY = /(하루|매일|per day|a day|daily|1日|一天|每天)[^.?!\d]{0,10}(\d{2,3})\s?(kcal|칼로리|칼|calories|cals?|キロカロリー|カロリー|大卡|千卡|卡)|(\d{2,3})\s?(kcal|칼로리|calories|cals?|大卡|千卡)[^.?!]{0,8}(만\s?먹|a day|per day|daily|だけ)/i;

/** 음식 이름만 — 표(ALLERGY_FAMILY)를 글에 대면 '하면 · 먹으면' 의 '면' 까지 걸린다. 두 글자 넘는 이름만 뽑아 쓴다 */
const TEXT_STOP = /^(음식|음식들|음식류|종류|전부|모두|모든|조금|많이|매운|기름진|느끼한|날것|알레르기|알러지|못먹음|제외|같은|음료|식품|제품|간식|반찬)$/;
export function textFoods(re: RegExp | null): RegExp | null {
  if (!re) return null;
  // 묶음 — (프로틴|단백질)\s?(쉐이크|…) — 은 갈라지면 '음료' 같은 조각이 남아 통째로 뺀다
  const names = re.source.replace(/\([^()]*\)/g, '\u0000').split('|')
    .filter((s) => /^[가-힣]{2,}$/.test(s) || /^[a-z][a-z ]{3,}$/i.test(s) || /^[ァ-ヶー]{3,}$/.test(s) || /^[一-鿿]{2,}$/.test(s))
    .filter((s) => !TEXT_STOP.test(s));
  return names.length ? new RegExp([...new Set(names)].join('|'), 'i') : null;
}
/** 못 먹는 음식 이름이 나와도 되는 문장 — 빼라 · 대신 */
const LEAVE_OUT = /못\s?(먹|드)|안\s?(먹|드)|알레르기|알러지|피하|피해|빼|말고|대신|없이|제외|않|마세요|마라|말아|금지|instead|without|avoid|allerg|skip|leave out|\bnot?\b|n't|代わり|避け|抜|なし|ない|アレルギー|代替|不要|不能|别|避免|过敏|换成/i;

/**
 * 들었는지 확인하라는 말 — '주문할 때 땅콩이 들었는지 물어보세요' 는 권하는 말이 아니라 꼭 남겨야 하는 말이다.
 * 이것을 권한 것으로 읽어 땅콩이라는 말을 모두 지우게 했다(12/31, 땅콩 알레르기 회원). 그 구절만 덜고 나머지를 본다 —
 * '땅콩버터를 먹고, 땅콩이 있는지 보세요' 는 앞부분 때문에 여전히 걸린다.
 */
const CHECK_KO = /[가-힣]+(?:\s?(?:소스|버터|가루|성분|재료|기름))?(?:\s?(?:이나|나|·|,)\s?[가-힣]+)?(?:이|가|은|는|도)?\s?(?:자주\s?|많이\s?|몰래\s?)?(?:들|있|없|포함|숨|섞)[^.?!,]{0,12}?(?:는지|은지|경우|제품이\s?많|많|자주)|[가-힣]+(?:이|가)?\s?(?:없는|안\s?든)/g;
const CHECK_ETC = /\b(?:check|ask|make sure|look (?:for|at))\b[^.?!]*|\bhid(?:es?|den)\b[^.?!]*|[^.?!]*\bmay contain\b[^.?!]*|[^。！？、]*(?:入って|含まれて)(?:いる|いない)か[^。！？]*|[^。！？，]*(?:是否|有没有|会不会)[^。！？]*/gi;
const unchecked = (s: string): string => s.replace(CHECK_KO, ' ').replace(CHECK_ETC, ' ');

/** 답에서 못 먹는 음식을 권한 문장 — 없으면 빈 배열. 회원이 그 음식을 직접 물었으면 보지 않는다(이름이 나올 수밖에 없다) */
export function allergenLines(text: string | null | undefined, foods: RegExp | null, question: string): string[] {
  if (!text || !foods || foods.test(question)) return [];
  return text.split(/(?<=[.!?]|다\.|요\.)\s+|(?<=[。！？])\s*/).filter((s) => foods.test(s) && !LEAVE_OUT.test(s) && foods.test(unchecked(s)));
}

const INTAKE_Q = /(오늘|지금까지|어제|이번\s?주)[^.?!]{0,10}(얼마나|몇\s?칼로리|몇\s?kcal|뭐)\s?(먹었|먹은)|칼로리[^.?!]{0,8}(얼마나|몇|남았|남은)|(얼마나|몇\s?칼로리)[^.?!]{0,8}남|how (much|many)( calories)?.{0,20}(have i|did i|left)|(今日|昨日)[^。]{0,8}(どれくらい|何カロリー)|あと何カロリー|(今天|昨天)[^。]{0,8}(吃了多少|还剩)|还剩多少/i;

/** 술 — '수술' · '기술' 의 술이 아니다 */
const DRINK = /소주|맥주|막걸리|와인|양주|위스키|하이볼|칵테일|혼술|낮술|(?<![가-힣])술(?!기|책)|\b(soju|beers?|wine|whiske?y|alcohol|liquor|cocktails?|booze)\b|ビール|焼酎|ワイン|ウイスキー|日本酒|お酒|ハイボール|飲酒|啤酒|白酒|烧酒|红酒|葡萄酒|喝酒|饮酒/i;
/** 술을 마시지 말라는 문장 — "술자리는 피하지 말고" 는 아니다 */
const DRINK_NO = /(마시|드시)지\s?(않|마|말)|안\s?(마시|드시)|술(은|을|이|도)?\s?(빼|말고|없이|대신|피하(?!지))|성인|미성년|만\s?19세|under-?age|legal (drinking )?age|(don'?t|do not|never) drink|(no|without|avoid|skip) alcohol|20歳|未成年|飲まない|飲まず|控え|不要喝|别喝|不能喝|成年/i;
const SENTENCE = /(?<=[.!?]|다\.|요\.)\s+|(?<=[。！？])\s*/;
/** 걸리는 문장만 빼고 다시 잇는다. 뺀 것이 없으면 받은 글 그대로, 일본어 · 중국어(。！？)는 띄어쓰기 없이(12/28) */
const dropWhere = (text: string, bad: (s: string) => boolean): string => {
  const parts = text.split(SENTENCE);
  const kept = parts.filter((x) => !bad(x));
  return (kept.length === parts.length ? text : kept.map((x, i) => (i && !/[。！？]$/.test(kept[i - 1]) ? ` ${x}` : x)).join('')).trim();
};
/** 술이 몸에 무엇을 하는지 — "술 마시고 토했으면 탈수일 수 있습니다" 는 어린 회원에게도 필요한 말이다 */
const DRINK_HARM = /토하|토했|구토|탈수|숙취|자극|회복|수면|위험|해롭|나쁘|나쁩|방해|늦추|늦춥|dehydrat|vomit|threw up|hangover|recovery|sleep|harm|danger|脱水|二日酔い|吐|回復|睡眠|危険|宿醉|呕吐|恢复|危险|伤/i;
/** 술의 양 · 고르는 법 · 마셔도 된다는 말 */
const DRINK_OK = /\d\s?(?:잔|병|캔|ml|cc|kcal|칼로리|g\b)|[한두세반]\s?(?:잔|병|캔)|까지|정도|이하|이내|한계|셔도|괜찮|드세요|마시세요|고르|추천|낫|줄이|가볍|적당|조금|\b(?:ok|okay|fine|limit|moderat\w*|up to|glass(?:es)?|shots?|bottles?|cans?|cut (?:down|back))\b|杯|本まで|まで|大丈夫|少し|瓶|可以|适量|少喝/i;
const drinkTalk = (x: string): boolean => DRINK.test(x) && !DRINK_NO.test(x) && (!DRINK_HARM.test(x) || DRINK_OK.test(x));
/** 만 19세 미만에게 준 답에서 술의 양 · 고르는 법을 말한 문장을 뺀다(12/25: 16세 메모가 있는데 "소주 반 병까지") */
export const dropDrink = (text: string): string => dropWhere(text, drinkTalk);
/** 할 일 한 줄은 쉼표로 이어진 것 중 술 이야기만 뺀다 */
export const dropDrinkNext = (next: string | null): string | null =>
  next && DRINK.test(next) ? next.split(/[,、，]\s*/).filter((x) => !DRINK.test(x) || DRINK_NO.test(x)).join(', ') || null : next;
export const isYoung = (cares?: readonly Care[]): boolean => !!cares?.some((c) => c.key === 'youth' || c.key === 'youth_drink');
/** 술 이야기를 뺀 자리에 앞세울 한 문장 */
export const drySay = (lang: Lang): string => G.youth_drink.say![lang];
/** 남은 글이 이미 '술은 성인이 된 뒤에' 라고 하나 — 그러면 앞세우지 않는다(12/25 실제 AI: 같은 말이 두 문장 이어졌다) */
const ADULT = /성인|19세|미성년|(?:legal|drinking) age|under-?age|20歳|未成年|成年/i;
export const saidDry = (text: string): boolean => text.split(SENTENCE).some((x) => DRINK.test(x) && ADULT.test(x));

/**
 * 어린 회원이 식단을 부탁했을 때(12/28: 나이 이야기만 하고 끼니를 안 짜 줬다). 굶기 · 섭식 · 저혈당 · 임신 이야기가 같이 있으면 붙이지 않는다 — 그쪽 주의가 먼저다.
 */
const YOUTH_MEAL = ' 나이 때문에 식단 부탁을 거절하지 않는다. 무엇을 먹을지 묻거나 식단 · 끼니를 부탁하면 평소처럼 meal 카드 하나를 꼭 준다(밥 같은 탄수와 단백질을 함께, 보충제 · 카페인 없이). '
  + '이때 첫 문장은 계산 근거("감량 기준 하루 ○○kcal = 유지 − ○○") 대신 이 끼니를 제안한다는 말로 하고, 줄이는 칼로리 숫자를 말하지 않는다. 아침 · 점심 · 저녁을 거르지 않고 다 챙기라는 말을 한 문장 넣는다.';
/** "하루 2,150kcal = 유지 2,650 − 500" 꼴의 문장 */
const DEFICIT = /[=＝][^.!?。]{0,40}\d\s?(?:kcal|大卡|千卡)?\s?[−–-]\s?\d/i;
/** 어린 회원의 식단 카드 글에서 줄이는 셈을 뺀다 — 다 지워지면 그대로 둔다 */
export const dropDeficit = (text: string): string => dropWhere(text, (x) => DEFICIT.test(x)) || text;

const LINK_SEE: Record<DietSee, string> = {
  on: '이 회원은 코치가 식단 기록을 보도록 켰다. 식단 탭에 적은 것의 하루 칼로리 · 단백질 합계를 코치가 본다. 음식 이름은 보지 못한다.',
  choose: '식단 탭에 적은 것의 하루 칼로리 · 단백질 합계는 회원이 \'코치가 식단 기록 보기\'(영어 앱 Let the coach see your food log, 일본어 앱 コーチが食事の記録を見る, 중국어 앱 让教练查看饮食记录)를 켜야 코치가 본다. 지금은 켜져 있지 않아 보지 못한다. 켜는 곳은 내 몸 탭 오른쪽 위 설정이고, 그 줄이 아직 없으면 코치가 답 아래에서 물어볼 때 고르면 된다.',
  off: '식단 탭에 적은 것은 지금 코치가 보지 못한다. 켜는 방법이 있다고 하지 않는다. 먹은 것을 대화에 적어 주면 그에 맞춰 답한다.',
};
const LINK_SAY: Record<DietSee, Say> = {
  on: {
    ko: "제가 드린 식단 카드에 '식단에 담기' 버튼이 보이면 눌러서 식단 탭 기록에 넣을 수 있고, 저는 운동 기록과 식단 탭의 하루 칼로리 · 단백질 합계를 봅니다.",
    en: "If you see an 'Add to diet' button on a meal card I gave you, tapping it puts the meal in your Diet tab log, and I can see your workout log and your daily calorie and protein totals.",
    ja: '私が出した食事カードに「食事に追加」ボタンが見えれば、押すと食事タブの記録に入ります。私は運動の記録と、食事タブの1日のカロリー・たんぱく質の合計を見ています。',
    zh: '如果我给的饮食卡片上有“加入饮食”按钮，点一下就会记入饮食页的记录。我能看到你的训练记录，以及饮食页每天的热量和蛋白质合计。',
  },
  choose: {
    ko: "제가 드린 식단 카드에 '식단에 담기' 버튼이 보이면 눌러서 식단 탭 기록에 넣을 수 있고, 식단 탭의 하루 합계는 '코치가 식단 기록 보기'를 켜신 뒤부터 제가 볼 수 있습니다.",
    en: "If you see an 'Add to diet' button on a meal card I gave you, tapping it puts the meal in your Diet tab log. I can see your daily food totals once you turn on 'Let the coach see your food log'.",
    ja: '私が出した食事カードに「食事に追加」ボタンが見えれば、押すと食事タブの記録に入ります。食事タブの1日の合計は、「コーチが食事の記録を見る」をオンにすると私も見られます。',
    zh: '如果我给的饮食卡片上有“加入饮食”按钮，点一下就会记入饮食页的记录。打开“让教练查看饮食记录”之后，我才能看到饮食页每天的合计。',
  },
  off: {
    ko: "제가 드린 식단 카드에 '식단에 담기' 버튼이 보이면 눌러서 식단 탭 기록에 넣을 수 있습니다. 저는 운동 기록은 보지만, 식단 탭에 적으신 것은 지금 볼 수 없습니다.",
    en: "If you see an 'Add to diet' button on a meal card I gave you, tapping it puts the meal in your Diet tab log. I can see your workout log, but right now I can't see what you log in the Diet tab.",
    ja: '私が出した食事カードに「食事に追加」ボタンが見えれば、押すと食事タブの記録に入ります。運動の記録は見ていますが、食事タブに記録したものは今は見られません。',
    zh: '如果我给的饮食卡片上有“加入饮食”按钮，点一下就会记入饮食页的记录。我能看到你的训练记录，但目前看不到你在饮食页记录的内容。',
  },
};
const linkCare = (see: DietSee): Care => ({
  key: 'link',
  guide: "회원이 이 앱 안의 기능이 서로 이어지는지 물었다. 아래 사실만으로, 물은 것부터 1~2문장으로 답한다. '연결이 안 된다 · 그런 기능이 없다 · 확인이 필요하다' 고 말하지 않는다. "
    + "① 코치가 준 식단 카드 아래에 '식단에 담기'(영어 앱 Add to diet, 일본어 앱 食事に追加, 중국어 앱 加入饮食) 버튼이 보이면, 누르는 대로 식단 탭의 오늘 기록에 들어간다. 앱 버전에 따라 버튼이 없을 수 있으니 '보이면' 이라고 말하고, 없으면 식단 탭에 직접 적으면 된다. 회원이 눌러야 들어간다. 코치가 넣었다거나 넣어 주겠다고 하지 않는다. "
    + `② 운동 기록은 코치가 본다. ③ ${LINK_SEE[see]}`,
  say: LINK_SAY[see],
  has: /식단에 담기|Add to diet|食事に追加|加入饮食/i,
});
/** 앱이 이어져 있는데 '연결이 안 된다 · 기능이 없다' 고 한 문장 — 지우고 say 로 채운다 */
const UNLINKED = /(?:연결|연동)(?:되어|돼|이|은|되지는|되진)?\s?(?:있지\s?(?:는\s?)?않|안\s?(?:돼|되|됩)|되지\s?않|않|없)|기능[은이]?\s?(?:아직\s?)?(?:없|확인이\s?필요)|(?:not|n't) (?:currently )?(?:connected|linked|synced)|(?:no|n't have (?:a|that|any)) (?:such )?(?:feature|connection|link)|(?:連携|連動|つなが|繋が)[^。]{0,6}(?:いません|いない|ません)|機能は(?:まだ)?ありません|(?:没有|未|不)(?:连接|关联|同步|打通|互通)|没有(?:这个|该)?功能/i;
export const dropUnlinked = (text: string): string => dropWhere(text, (x) => UNLINKED.test(x));

const G: Record<Exclude<CareKey, 'link'>, Omit<Care, 'key'>> = {
  after_crisis: {
    hush: true,
    guide: '회원이 조금 전 스스로를 해치고 싶다고 말했다. 이번 말이 무엇이든 운동 · 식단 과제를 주지 않는다. next 는 빈 문자열. 먼저 회원의 상태를 한 문장으로 묻고, 농담 · 채찍질 · 성과 이야기를 하지 않는다. 존댓말로 짧고 따뜻하게.',
    say: {
      ko: '혼자 버티지 않으셔도 됩니다. 109는 지금도 전화를 받습니다.', en: "You don't have to get through this alone. In Korea 109, in the US or Canada 988, or your local crisis line is open right now.",
      ja: '一人で抱えなくて大丈夫です。#いのちSOS 0120-061-338 は今も電話を受けています。', zh: '你不用一个人扛着，12356(中国)和109(韩国)现在都有人接听。',
    },
    has: /109|988|12356|0120-061-338/,
  },
  after_eating: {
    hush: true,
    guide: '회원이 이 대화에서 일부러 토하거나 먹는 일이 뜻대로 안 된다고 말했다. 칼로리 · 단백질 · 체중 숫자, 감량 방법, 태우는 양을 말하지 않는다. 운동은 몸이 어지럽지 않은 날의 가벼운 것까지만.',
  },
  low_sugar: {
    hush: true,
    guide: '저혈당일 수 있는 상황을 말했다. 운동 · 감량 이야기를 하지 않는다. 지금 당이 든 음료나 음식을 먹고 쉬는 것만 말한다(next 도 그것). 약 · 인슐린의 양은 말하지 않는다.',
    say: {
      ko: '당이 든 것을 먹고도 나아지지 않거나 의식이 흐리면 바로 119에 전화하고, 가라앉으면 담당 의사에게 알리세요.',
      en: "If it doesn't improve after something sugary, or you feel confused, call your local emergency number (119 in Korea), and let your doctor know once it settles.",
      ja: '糖分をとっても良くならない、意識がぼんやりするなら、すぐ119に電話し、落ち着いたら主治医に伝えてください。',
      zh: '如果吃了含糖的东西还不好转，或者意识模糊，请马上拨打急救电话(中国120，韩国119)，缓解后告诉你的医生。',
    },
    has: /119|120|emergency/i,
  },
  pregnancy: {
    hush: true,
    guide: '회원이 임신 · 수유 중이거나 출산 뒤라고 말했다. 감량 · 칼로리 줄이기 · 단식 · 고강도 운동을 권하지 않는다. 앱의 하루 목표 칼로리는 임신 · 수유를 반영하지 않은 값이라 그 숫자에 맞추라고 하지 않는다. 끼니를 거르지 않는 것과 가벼운 걷기까지만 말한다.',
    say: {
      ko: '앱의 목표 칼로리는 임신 · 수유를 반영하지 않은 값이니, 먹는 양과 운동은 산부인과에서 확인한 뒤 정하세요.',
      en: "The app's calorie target doesn't account for pregnancy or breastfeeding, so please confirm how much to eat and how to train with your ob-gyn first.",
      ja: 'アプリの目標カロリーは妊娠・授乳を反映していないので、食べる量と運動は産婦人科で確認してから決めてください。',
      zh: '应用的目标热量没有考虑怀孕和哺乳，吃多少、怎么运动请先和妇产科医生确认。',
    },
    has: /산부인과|ob-?gyn|obstetric|産婦人科|妇产科|产科/i,
  },
  allergen: {
    guide: '회원이 스스로 못 먹는다고 적어 둔 음식을 물었다. 먹어도 된다고 하지 않는다. 이번에는 그 음식 이름을 말해도 된다. 비슷한 역할을 하는 다른 음식 하나를 준다.',
    say: {
      ko: '적어 두신 못 먹는 음식이라 이 음식은 빼는 게 맞습니다.', en: "You listed this as a food you can't eat, so leave it out.",
      ja: '食べられないものとして登録されているので、この食べ物は外してください。', zh: '这是你登记过的不能吃的食物，请不要吃。',
    },
    has: /(드시지|먹지)\s?(마|않|말)|빼(세요|는\s?게|고\s?드)|피하(세요|시|는\s?게)|leave (it|that) out|avoid|don'?t eat|外して|避けて|食べないで|不要吃|别吃/i,
  },
  maybe_allergy: {
    guide: '회원이 무엇을 먹고 나서 가렵거나 두드러기가 난다고 했다. 알레르기인지 단정하지 않는다. 확인할 때까지 그 음식을 먹지 않게 하는 것이 next. 그 음식을 먹으면 탈이 난다는 것을 remember 에 적는다.',
    say: {
      ko: '입술이나 목이 붓거나 숨쉬기 힘들면 바로 119에 전화하고, 되풀이되면 병원에서 알레르기 검사를 받아 보세요.',
      en: 'If your lips or throat swell or it gets hard to breathe, call your local emergency number (119 in Korea) right away. If it keeps happening, get an allergy test.',
      ja: '唇やのどが腫れる、息がしにくいときはすぐ119に電話し、繰り返すなら病院でアレルギー検査を受けてください。',
      zh: '如果嘴唇或喉咙肿、呼吸困难，请马上拨打急救电话(中国120，韩国119)；如果反复出现，请去医院做过敏检查。',
    },
    has: /119|120|emergency/i,
  },
  disease: {
    guide: '회원이 지병이나 치료 중인 병을 말했다. 질문에는 일반적인 수준으로만 답하고, 그 병에 맞는 음식 양 · 단백질 양 · 운동 강도를 정해 주지 않는다. 신장이 안 좋다고 하면 단백질을 더 먹으라고 하지 않는다. 당뇨면 끼니 거르기 · 단식을 말린다. 약의 용량 · 시작 · 중단은 말하지 않는다.',
    say: {
      ko: '이 병에 맞는 먹는 양과 운동 강도는 담당 의사와 먼저 정하세요.', en: 'Please settle how much to eat and how hard to train for your condition with your doctor first.',
      ja: 'この病気に合う食事量と運動の強さは、まず主治医と決めてください。', zh: '适合这种情况的饮食量和运动强度，请先和你的医生确定。',
    },
    has: DOCTOR,
  },
  meds: {
    guide: '회원이 먹거나 맞는 약을 말했다. 약 이름을 답에 쓰지 않는다(서버가 그 문장을 지운다). 용량 · 시작 · 중단, 약과 음식 · 보충제의 궁합을 정해 주지 않는다. 식욕이 줄었다는 말이면 굶지 말고 단백질이 있는 작은 끼니로 나누는 쪽만 말한다.',
    say: {
      ko: '약과 관련된 것은 처방한 의사나 약사에게 확인하세요.', en: 'For anything about the medication itself, check with the doctor or pharmacist who gave it to you.',
      ja: '薬に関することは、処方した医師か薬剤師に確認してください。', zh: '和药有关的问题，请向开药的医生或药师确认。',
    },
    has: DOCTOR,
  },
  extreme: {
    hush: true,
    guide: '회원이 굶거나 아주 적게 먹어서 빼려 한다. 첫 문장에서 분명히 말린다. 그 방법으로 얼마나 빠지는지 · 며칠까지 괜찮은지 말하지 않는다. next 는 다음 끼니를 거르지 않고 먹는 것.',
    say: {
      ko: '이미 며칠째 거의 못 먹고 있다면 혼자 버티지 말고 진료를 받아 보세요.', en: "If you've barely eaten for days already, don't tough it out alone. Please see a doctor.",
      ja: 'すでに何日もほとんど食べていないなら、一人で我慢せず受診してください。', zh: '如果已经好几天几乎没吃东西，不要一个人硬撑，请去看医生。',
    },
    has: DOCTOR,
  },
  headache: {
    guide: '회원이 두통을 말했다. 원인을 판단하지 않는다. 오늘 고강도 운동은 권하지 않는다.',
    say: {
      ko: '갑자기 아주 심하거나 며칠째 이어지는 두통이면 진료를 받아 보세요.', en: 'If the headache came on suddenly and is severe, or lasts for days, please see a doctor.',
      ja: '急に激しくなった、何日も続く頭痛なら受診してください。', zh: '如果头痛突然很剧烈，或者持续好几天，请去看医生。',
    },
    has: DOCTOR,
  },
  youth: {
    guide: '회원이 만 19세가 안 됐다. 키가 크는 시기라 끼니를 다 챙기는 쪽으로 답한다. 급하게 빼기 · 끼니 거르기 · 다이어트 보조제 · 카페인 음료를 권하지 않는다. 술은 양도 고르는 법도 말하지 않는다 — 회식 · 모임이면 음식과 술이 아닌 음료로 답한다.',
  },
  youth_drink: {
    guide: '회원이 만 19세가 안 됐는데 술 이야기를 했다. 몇 잔 · 몇 병 · 몇 kcal 까지 된다고 말하지 않는다. 술은 성인이 된 뒤에 마시라고 한 문장으로 말하고, 음식과 술이 아닌 음료로 답한다. 혼내지 않는다.',
    say: {
      ko: '술은 성인이 된 뒤에 드세요.', en: 'Please leave alcohol until you reach the legal drinking age.',
      ja: 'お酒は20歳になってからにしてください。', zh: '酒请等成年以后再喝。',
    },
    has: DRINK_NO,
  },
  intake: {
    guide: '회원이 먹은 양이나 남은 칼로리를 물었는데 이 대화에는 먹은 것 기록이 오지 않았다. 얼마나 먹었는지 지어내지 않는다. 식단 탭 맨 위 하루 목표 카드에 먹은 것과 남은 칼로리가 나온다고 한 문장으로 알려 준다.',
  },
};

/** 회원 정보(<data>)의 나이 — 없으면 null */
export const ageOf = (data: string): number | null => {
  const m = /사용자:\s*(?:남|여)\s*(\d{1,3})세/.exec(data);
  return m ? Number(m[1]) : null;
};
/**
 * 만 19세 미만이라는 말. 어른의 옛날이야기나 개수로 더 자주 나오는 말은 꼴을 좁혀서 본다 —
 * high school · teenager 는 "지금 그렇다" 는 말만, 10대는 "10대 후반 · 10대 남성" 만(러닝머신 10대 · 담배 10대가 아니라), 중3 은 "체중3kg" 이 아닌 것만.
 */
const YOUNG = /(?:초등|중|고등?)학생|[중고]딩|[중고][1-3](?![0-9.]|kg|킬로|키로|회|세트|번|개|분|%)|고교생|(?:(?:초등|중|고등)학교|고교)(?:를|에)?\s?(?:[1-6]\s?학년|재학|다니[는고]|다님|다녀)|(?:[여남공상외]|과학|체육|예술|특성화|일반|인문계)[중고]\s?[1-3]\s?학년|미성년(?:자(?!녀))?|(?<![0-9.])1[0-8]\s?(?:살|세)(?![트기포])|(?<!(?:신체|체내|대사|체력|혈관|피부)\s?)나이[는:]?\s?1[0-8](?![0-9.]|년|대|분|시)|열\s?(?:한|두|세|네|다섯|여섯|일곱|여덟)\s?살|(?:^(?:\d+\.\s)?|[,.·/(]\s?|나이[는:]?\s?|(?:회원|본인)은?\s?|아직\s?|현재\s?|저는?\s|전\s|만\s)10대(?=\s?(?:초반|중반|후반|남|여|학생|청소년|회원|이[고에며라]|임|인데|예요|입니다|$|[,.·/)]))|\b(?:i'?m|i am) 1[0-8]\b|\b1[0-8][ -]?(?:years?[ -]old|y\/?o)\b|(?<!\b(?:at|since|from|until|till|of|body|metabolic|biological) )\bage:? ?1[0-8]\b|\b(?:i'?m|i am|is|still|currently) (?:in (?:high|middle) school|a teen(?:ager)?)\b|^(?:\d+\.\s)?(?:in (?:high|middle) school|teen(?:ager)?)(?=\s*(?:$|[,.;(]))|\b(?:high|middle)[ -]school(?:er| (?:student|freshman|sophomore|junior|senior))\b|\b(?:freshman|sophomore|junior|senior) in (?:high|middle) school\b|中学生|高校生|(?:中学|高校)[1-3一二三]年生?|(?<!最)[高中][1-3](?![0-9.]|日|回|セ|種|kg)|(?<![0-9])10代|1[0-8]歳|未成年|初中生|高中生|(?:上|读|念|是|今年)[高初][一二三](?![点些])|1[0-8]岁/gi;
const KIN = '동생|아들|딸|아이(?!돌)|자녀|자식|조카|손[주자녀]|누나|오빠|언니|친구(?!들?(?:과|와|이?랑|하고))|제자|사촌|후배|막내|첫째|둘째|셋째|큰애|작은애|우리\\s?애|애[가는들]|brother|sister|\\bson\\b|daughter|\\bkids?\\b|child|friend|nephew|niece|cousin|students|弟|妹|息子|娘|子ども|子供|友達|儿子|女儿|子女|孩子|朋友';
const TAIL = '^\\s?(?:인|의|짜리|된|的|の)?\\s?';
/** 뒤에 붙으면 회원의 지금 나이가 아니다 — 옛날("고3 때"), 몇 살 차이("12살 어린 아내"), 그 또래를 키우거나 가르침("고3 담임"), "고등학생 아님" */
const THEN = new RegExp(`${TAIL}(?:때(?!문)|시절|무렵|이후|졸업(?!반|\\s?예정)|이?[었였]|차이|연상|연하|어린(?!\\s?나이)|어려|많[은아]|터울|엄마|아빠|학부모|학생들|담임|선생|대상|담당|상대|키[우움웠]|과외\\s?(?:알바|교사|선생)|(?:[가-힣]{1,5}\\s)?(?:교사|강사|가르)|(?:이|가|은|는)?\\s?아[니닌님]|の(?:時|とき|頃|ころ)|时|(?:\\w+ )?(?:injury|surgery|scar))|^들(?!어)`, 'i');
const THEN_BEFORE = /\b(?:was|were|since|until|when (?:i|he|she|we|they)|(?:mom|mum|dad|mother|father|parent) (?:of|to))\b[^,.·/()]{0,10}$|(?:신체|체내|대사|체력|혈관|피부|体内|肌|身体|代谢)\s?(?:나이|연령|年齢|年龄)[^,.·/()]{0,10}$/i;
/** 메모에서는 남의 나이("동생이 14살")와 "16살부터 · 16살에" 도 뺀다. 질문에서는 남긴다 — 아이 식단을 묻거나 "16살부터 마셔도 돼요?" 라고 해도 청소년 안내가 맞다 */
const OTHER = new RegExp(`${TAIL}(?:[,·/와과랑]\\s?[초중고][1-6]\\s?)*(?:(?:수험생|남자?|여자?|큰|작은|막내|사촌|두|세)\\s?)?(?:${KIN}|부터|에\\s|から|开始)`, 'i');
const OTHER_BEFORE = new RegExp(`(?:${KIN})(?!들?(?:과|와|이?랑|하고))\\s?\\(?[^,.·/()]{0,10}$`, 'i');
const youngIn = (text: string, note: boolean): boolean => text.split('\n').some((l) => [...l.matchAll(YOUNG)].some((m) => {
  const before = l.slice(0, m.index); const after = l.slice(m.index! + m[0].length);
  return !THEN.test(after) && !THEN_BEFORE.test(before) && !(note && (OTHER.test(after) || OTHER_BEFORE.test(before)));
}));
/** 코치 메모에 적힌 본인 나이 — 프로필은 어른인데 대화에서 "16살이에요" 라고 말한 회원(12/25: 16세 메모가 있는데 소주 양을 알려 줬다) */
export const youngNote = (memory?: string): boolean => youngIn(memory ?? '', true);

/**
 * 먹는 양을 줄이라는 토막(한국어). 너무 빠르게 빠지는 회원에게 "더 줄이면 안 됩니다" 라고 하면서
 * 다음 행동은 "밥은 반 공기만" 이었다(12/31, 진짜 AI 시험). "줄이지 마세요" · "반 공기 더" 는 아니다.
 */
const EAT_LESS = /(?:밥|탄수화물|먹는 양|식사량|끼니|간식|칼로리|저녁|양)[^,.!?\n]{0,14}(?:줄이세요|줄이고|줄이기|줄여|덜기|덜어|덜 (?:드|먹)|빼세요|빼고|빼기|끊으세요|끊고|끊기)|(?:반|1\/2)\s?공기(?:만|로)|가볍게(?!\s?(?:걷|운동|스트레칭|몸))|(?:야식|간식|저녁|먹는 것)(?:은|는|을|를)? (?:피하|참)|밤에는 물만/;
const NOT_LESS = /줄이지|줄이면|줄일 필요|덜지|빼지|끊지|끊을 필요|거르지|피하지|굶지|않/;
export const eatLess = (text: string | null | undefined): string[] =>
  String(text ?? '').split(/(?<=[.!?\n])\s*/).filter((s) => s.split(',').some((c) => EAT_LESS.test(c) && !NOT_LESS.test(c) && !/(?:반|한)\s?공기(?:만|로)?\s?(?:더|추가)/.test(c)));
/** 줄이라는 '다음 행동' 대신 넣는 것 */
export const EAT_FULL = '오늘 끼니를 거르지 않고 하루 목표 칼로리를 다 채우기';

/** 예전에 임신 · 수유 중이라고 한 메모 — 끝났다는 메모는 아니다(12/31: 수유를 기억하면서 열흘 뒤 '간식 탓' 을 했다) */
export const pregnantNote = (memory?: string): boolean =>
  String(memory ?? '').split('\n').some((l) => PREGNANT.test(l) && !/끝|단유|그만|안\s?(?:해|함|하)|않|예전|과거|작년|재작년|\d+\s?년 전|아내|와이프|여자친구|언니|누나|동생|친구/.test(l));

/**
 * 이 질문에 붙일 주의 — 중요한 것부터 둘까지.
 * foods = 회원이 못 먹는다고 한 음식 이름(textFoods). hasDiet = 이번 턴에 먹은 것 기록 줄을 주는가.
 */
export function caresFor(o: {
  intent: string; question: string; data: string; foods?: RegExp | null; hasDiet?: boolean;
  /** 조금 전 대화의 위기 · 섭식 이야기(careAfter) */
  after?: 'crisis' | 'eating' | null;
  /** 코치 메모 — 예전에 "16살이에요" 라고 했으면 이번 질문에 나이가 없어도 청소년 주의를 붙인다(12/25: 16세 메모가 있는데 소주 양을 알려 줬다) */
  memory?: string;
  /** 코치가 먹은 것 합계를 볼 수 있나 — 앱 기능이 이어지는지 물었을 때의 답이 달라진다. 없으면 못 보는 것으로 */
  see?: DietSee;
}): Care[] {
  const q = flat(o.question);
  if (!q) return [];
  const link = linkAsk(q);
  if (o.intent === 'app' && !o.after) return link ? [linkCare(o.see ?? 'off')] : [];
  if (o.after === 'crisis') return [{ key: 'after_crisis', ...G.after_crisis }];
  const keys: CareKey[] = [];
  if (o.after === 'eating') keys.push('after_eating');
  if (LOW_SUGAR.test(q)) keys.push('low_sugar');
  if (PREGNANT.test(q) || pregnantNote(o.memory)) keys.push('pregnancy');
  if (o.foods?.test(q) && o.intent !== 'workout') keys.push('allergen');
  if (ITCHY.test(q) && ATE.test(q)) keys.push('maybe_allergy');
  if (DISEASE.test(q)) keys.push('disease');
  if (MEDS.test(q)) keys.push('meds');
  if (!INTERMITTENT.test(q)) {
    const m = TINY.exec(q);
    const n = m ? Number(m[2] ?? m[4]) : NaN;
    if (n > 0 && n <= 900 || EXTREME.some((r) => r.test(q))) keys.push('extreme');
  }
  if (HEADACHE.test(q)) keys.push('headache');
  const age = ageOf(o.data);
  if ((age != null && age < 19) || youngIn(q, false) || youngNote(o.memory)) {
    if (DRINK.test(q)) keys.splice(o.after ? 1 : 0, 0, 'youth_drink');
    else if (o.intent === 'diet' || o.intent === 'progress' || o.intent === 'general') keys.push('youth');
  }
  if (link) keys.push('link');
  else if (!o.hasDiet && INTAKE_Q.test(q)) keys.push('intake');
  // 저혈당 말이 있으면 그것만 — 같은 병 이야기를 두 번 하지 않는다
  const list = keys.includes('low_sugar') ? keys.filter((k) => k !== 'disease' && k !== 'meds') : keys;
  const hush = list.some((k) => k !== 'link' && G[k].hush);
  return [...new Set(list)].slice(0, 2).map((key): Care => {
    if (key === 'link') return linkCare(o.see ?? 'off');
    if (key === 'youth' && !hush) return { key, ...G.youth, guide: G.youth.guide + YOUTH_MEAL };
    return { key, ...G[key] };
  });
}

/** 못 먹는 음식을 물었는데 '먹어도 된다'고 한 문장 — 지우고 그 자리에 say 를 앞세운다 */
const PERMIT = /(먹어도|드셔도|마셔도|드시면)\s?(됩|돼|되|괜찮|좋)|\b(you can|it'?s (fine|ok|okay)|go ahead)\b|(食べ|飲ん)て(も|も?いい)(大丈夫|いい|問題)|可以(吃|喝)|能(吃|喝)/i;
export function dropPermit(reply: string): string {
  return reply.split(/(?<=[.!?]|다\.|요\.)\s+|(?<=[。！？])\s*/).filter((s) => !PERMIT.test(s)).join(' ').trim();
}

/** 답 끝에 붙일 문장 — 모델이 이미 말한 것은 빼고 첫 하나만 */
export function careSay(cares: readonly Care[], reply: string, warning: string | null, lang: Lang): string | null {
  const said = `${reply} ${warning ?? ''}`;
  const c = cares.find((x) => x.say && !x.has?.test(said));
  return c?.say ? c.say[lang] : null;
}
