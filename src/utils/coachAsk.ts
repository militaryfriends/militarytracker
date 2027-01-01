/**
 * 코치에게 한 말 → '운동 조절'(12/25). "무릎 아픈데 오늘 뭐 해요?" 라고 물은 사람에게 답만 주고 끝내면 오늘 운동은 그대로다.
 * 답 아래에 [무릎 피해서] 버튼을 띄워 그 자리에서 오늘 운동까지 바꾸게, 말에서 아픈 곳 · 나은 곳 · 시간 · 컨디션을 찾는다.
 * AI 를 부르지 않고 기기 안에서만 본다. 버튼은 틀리게 뜨는 것이 안 뜨는 것보다 나쁘니 확실한 말만 잡는다.
 * 순수 함수 — Hermes 에서도 돌게 뒤돌아보기(lookbehind)는 쓰지 않는다.
 */
import { JOINTS, type Joint } from '../data/joints';
import { careAfter, careKind } from './coachCare';
import { formAsk } from './formPain';
import type { HeardMove } from './coachHearPlan';
import { jointTalk } from './coachTopic';
import { careDay } from './todayFit';

export interface CoachAsk { pain: Joint[]; healed: Joint[]; mins: number | null; light: boolean }

/** 부위 낱말(한 · 영 · 일 · 중). 손목 · 발목이 '목' 에, 手首 · 足首 가 '首' 에 걸리지 않게 먼저 지운다 */
const PART: [Joint, RegExp][] = [
  // 병명도 부위다("디스크 있는데 데드리프트 해도 돼요?", 12/25) — 목 디스크가 허리로 가지 않게 먼저
  ['neck', /목\s?디스크|경추/gi],
  ['wrist', /손목|\bwrists?\b|手首|手腕/gi], ['ankle', /발목|\bankles?\b|足首|脚踝|脚腕/gi],
  ['shoulder', /어깨|회전근개|오십견|\bshoulders?\b|\brotator cuff\b|肩/gi], ['elbow', /팔꿈치|(?:테니스|골프)\s?엘보|\belbows?\b|肘|ひじ/gi],
  ['back', /허리|디스크|척추|요추|좌골\s?신경통|협착증?|\b(?:lower )?back\b(?!\s?(?:squats?|days?|rows?|extensions?|workouts?|exercises?)\b)|腰/gi], ['hip', /고관절|사타구니|서혜부|\bhips?\b(?!\s?(?:thrusts?|hinges?)\b)|\bgroin\b|股関節|髋/gi],
  ['knee', /무릎|반월판|십자인대|\bknees?\b|膝|ひざ/gi], ['neck', /(?:^|[\s,.!?])목(?=이|은|도|에|뒤|\s|$)|\bneck\b|首|脖子|颈/gi],
];
/** 아프지 않다 · 나았다 — 아프다보다 먼저 본다 */
const WELL = /안\s?아(?:파(?!질)|픈데|픕|프네|프다|프고|팠)[가-힣]*|아프지\s?않(?:아|네|다|은데|습|고)[가-힣]*|통증[이은도]?\s?(?:(?:이제|다|싹|완전히)\s?)*(?:없어|사라|가셨|없네|없습)[가-힣]*|(?:다|완전히|싹|이제|이젠)\s?나았[가-힣]*|회복\s?(?:됐|되었|했)[가-힣]*|(?:이제|이젠|많이)\s?괜찮(?:아(?!지)|네|습|은데)[가-힣]*|괜찮아졌[가-힣]*|(?:오늘|지금)(?:은|는)\s?(?:좀\s?|다\s?)?(?:괜찮(?:아(?!지|질)|네|습|은데)|멀쩡)[가-힣]*|(?:doesn'?t|does not|don'?t|no longer) (?:really )?hurts?(?: any ?more| now)?|pain (?:is |has )?(?:all |totally )?(?:gone|went away|disappeared)|(?:fully |completely |all )?(?:healed|recovered)|痛く(?:ない|なくな)[ぁ-ん]*|痛み(?:が|は)?(?:もう)?(?:なくな|消え)[ぁ-んっ]*|治(?:りました|った)|(?:不|没)(?:再)?(?:疼|痛)了?|(?:疼痛?|痛)?(?:已经)?(?:好了|恢复了|消失了)/gi;
/** 아프다는 말이 아닌 것 — 예방 · 가정 · 묻기 */
const SKIP = /에\s?안\s?좋[가-힣]*|안\s?아(?:프게|프려면|프면|플|파질)[가-힣]*|아프지\s?않(?:게|으려면|도록)|아픈\s?(?:데|곳|부위)[가-힣]{0,2}\s?(?:딱히|전혀)?\s?없[가-힣]*|(?:통증|부상)[이은을의]?\s?(?:없이|예방|방지|위험|걱정|안\s?(?:당|나))[가-힣]*|아플까\s?봐|(?:avoid|prevent)\w*(?: an?| any)? (?:injur\w*|pain)|without pain|(?:怪我|ケガ)の?(?:予防|防)|预防(?:受伤|损伤)/gi;
const PAIN = /뻐근|뻣뻣|아[파픈픕픔]|아프|아플|아팠|통증|시큰|찌릿|쑤[시셔신]|욱신|삐었|삐끗|접질|결[려리]|저[려리린]|다쳤|다친|불편|안\s?좋|땡[겨기긴]|부었|파열|염좌|건초염|(?:안|덜)\s?나[았아]|낫지\s?않|담(?:이)?\s?(?:걸|왔|들)|(?:테니스|골프)\s?엘보|디스크|오십견|협착|좌골\s?신경통|손목\s?터널|(?:반월판|십자인대)\s?(?:다|수술|파|손상|찢|끊)|\bhurt(?:s|ing)?\b|\bpain(?:ful)?\b|\bach(?:e|es|ing)\b|\bsore\b|\binjured\b|\bsprained\b|痛|違和感|捻挫|疼|扭伤|扭到|受伤|不舒服/gi;
/** 부위 바로 뒤에서만 아픔으로 보는 말 — "어깨 운동 기구가 불편해요" 는 어깨가 아닌 기구 이야기다 */
const WEAK = /^(?:불편|안\s?좋|땡)/;
/** '뻐근 · 뻣뻣' 은 관절 바로 뒤에서만("고관절이 뻐근해요", 12/25) — 어깨 · 가슴 · 다리가 뻐근한 것은 어제 운동한 근육일 때가 많다 */
const STIFF = /^(?:뻐근|뻣뻣)/;
const STIFF_AT = /(?:목|허리|고관절|사타구니|무릎|발목|손목|팔꿈치)\s?(?:이|가|은|는|도|쪽이)?\s?(?:(?:좀|너무|많이|살짝|계속|자꾸)\s?){0,2}$/;
/** 근육통 · 배탈 · 감기는 관절 이야기가 아니다 */
const NOT_JOINT = /근육통|알\s?배|soreness|\bdoms\b|筋肉痛|酸痛/i;
const SICK = /감기|몸살|독감|코로나|두통|복통|설사|체했|토할|어지러|열이?\s?(?:나|있|\d)|3[7-9]\s?도|fever|flu\b|a cold|nause|dizzy|風邪|発熱|熱が|めまい|感冒|发烧|头晕/i;
/** 컨디션이 좋다는 말은 아니다 — "컨디션 너무 좋아요 더 해도 돼요?" 에 [가볍게] 가 떴다(12/25) */
const TIRED = /컨디션(?!(?:이|은|도|가)?\s?(?:너무|아주|정말|진짜|되게|엄청|완전|오늘)?\s?(?:좋|최고|괜찮|짱|굿))|몸이?\s?(?:무거|찌뿌|처지|안\s?좋)|못\s?(?:잤|자고)|밤을?\s?(?:샜|새)|잠을?\s?(?:거의|설|못)|수면\s?부족|너무\s?피곤|\bslept\b.{0,12}\b[1-5] ?h|didn'?t sleep|no sleep|exhausted|寝不足|しか寝て|体が重い|体調が悪|没睡(?:好|着)|只睡了|熬夜|身体(?:很|好)?(?:重|累)/i;
const FOOD = /먹|마시|음식|식단|칼로리|\beat|\bfood|食べ|食事|吃|食物/i;
const CARDIO = /유산소|걷|걸어|러닝|런닝|달리|뛰|자전거|사이클|계단|\bcardio\b|\bwalk|\brun(?:ning)?\b|有酸素|ウォーキング|走|有氧|跑步/i;

/**
 * 운동을 이어 갈 때가 아닌 말 — 코치가 119 · 진료 · 상담을 안내하는 자리다. "가슴이 조이고 왼쪽 어깨가 아파요" 의 119 안내 아래에
 * [어깨 피해서] 버튼이 붙던 것(12/25). 하나라도 있으면 시간 · 컨디션까지 아무 버튼도 띄우지 않는다. 넓게 잡아도 잃는 것은 버튼 하나다.
 */
const URGENT = [
  // 가슴 · 숨 · 정신 — '가슴 운동하면 어깨가 아파요' 는 가슴이 아픈 것이 아니라 바로 붙은 말만 본다
  /(?:가슴|흉부|심장|명치)(?:이|은|도|에|쪽이?)?\s?(?:너무|좀|계속|자꾸|갑자기|막)?\s?(?:통증|아프|아파|아픈|아픕|아팠|조이|조여|답답|쥐어짜|뻐근|두근|쿵쾅|압박|타는)|흉통/i,
  /숨\s?(?:이|을)?\s?(?:안|못|막|차|가쁘|가빠)|숨\s?쉬|호흡\s?곤란|과호흡|실신|기절|정신을?\s?(?:잃|놓)|정신이\s?(?:혼미|흐)|쓰러(?!스)|어지러|어질|발작|의식/i,
  // 신경 · 못 쓰는 다리 · 부러짐(파열 · 수술처럼 이미 진단받은 것은 그 부위를 피하는 게 맞아 뺐다)
  /마비|감각이?\s?(?:없|둔|이상)|어눌|소변|대변|오줌|혈뇨|횡문근|(?:다리|팔|손|발|한쪽)[^.!?]{0,8}힘이?\s?(?:안\s?들어|빠지|빠져|풀리|풀려|없)/i,
  /뚝\s?(?:소리|하|끊)|(?:우두둑|우드득|뿌드득|빠직|퍽|툭|딱|빡)\s?(?:하는\s?)?(?:소리|하고|하더니)[^.!?]{0,24}(?:못|없|부었|부어|멍)|(?:붓|부었|부어|부은)[^.!?]{0,10}(?:뜨거(?!운\s?(?:찜질|물|팩|수건|샤워|탕))|뜨겁|화끈|빨갛|빨개)|부러|골절|탈[구골]|(?:어깨|팔|팔꿈치|손목|손가락|무릎|고관절|발목)[이가]?\s?(?:또\s?|다시\s?)?빠[졌지진질]/i,
  /못\s?(?:걷|걸|움직|펴|굽|디디|딛)|걷지(?:도|를|는)?\s?못|움직이지(?:도|를|는)?\s?(?:못|않)|(?:걸을|움직일|디딜)\s?수\s?(?:가\s?)?없|머리[를에가]?[^.!?]{0,8}(?:부딪|박았|박고|찧|맞았|맞고|다쳤)/i,
  // 열 · 더위 · 알레르기 · 목이 붓는 것(관절이 아니다)
  /열이\s?(?:나|있|펄펄|심|\d)|고열|오한|(?:3[89]|4[0-2])\s?도|열사병|일사병|탈진|더위\s?(?:를\s?)?먹|알레르기|두드러기|(?:입술|혀|목구멍|(?:^|[\s,.!?])목)[이가도]?\s?(?:퉁퉁\s?)?(?:붓|부어|부었|부은|조이|조여)/i,
  /죽고\s?싶|죽어\s?버리|죽었으면|자살|자해|살기\s?싫|사라지고\s?싶|극단적/i,
  /\bchest (?:pains?|hurts?|aches?|(?:feels?|is) (?:tight|heavy))|tight(?:ness)? in my chest|\bheart (?:is )?(?:racing|pounding)|breath|\bfaint|passed out|black(?:ed|ing) out|dizz|\bnumb(?!er)|paraly|seizure|can'?t (?:walk|move|stand|feel|bend|straighten|pee|urinate|control)|bladder|\burine\b|\bpee\b|rhabdo|incontinen|\blegs? (?:feels?|are|is|went|gets?|getting|going) (?:so |really |very )?weak|weakness in my/i,
  /\bbroke\b|\bbroken\b|fractur|dislocat|\bpopp(?:ed|ing)\b|\bout of (?:its |the )?(?:socket|place|joint)\b|swollen[^.!?]{0,14}\b(?:hot\b(?! (?:pack|water|bath|shower|compress))|red\b)|hit my head|concussion|\bfever|heat ?stroke|allerg|\bhives\b|suicid|kill myself|want to die|self[- ]?harm/i,
  /胸[がはも]?\s?(?:苦し|痛|締|しめつけ|圧迫)|動悸|息(?:が|苦|切れ)|呼吸|失神|気を失|倒れ|めまい|けいれん|麻痺|感覚が?な|力が入[らり]|尿|おしっこ|横紋筋|便[がを]?[^。！？]{0,4}(?:出な|出ま|漏れ|我慢でき)|歩け(?:な|ません)|動かせ(?:な|ません)|骨折|折れ|脱臼|外れた|抜けた|腫れ[^。！？]{0,8}(?:熱|赤)|頭を(?:打|ぶつ)|発熱|熱が|熱中症|アレルギー|じんましん|死にたい|自殺|消えたい/i,
  /胸(?:口|部)?(?:很|好|有点)?(?:闷|痛|疼|紧)|心慌|心悸|喘不|呼吸|头晕|晕倒|昏倒|抽搐|麻木|没(?:有)?(?:知觉|感觉)|瘫|使不上(?:力|劲)|(?:腿|脚)[^。！？]{0,4}(?:没力|无力|没劲|发软)|失禁|憋不住|尿|小便|横纹肌|走不了|动不了|不能(?:走|动)|骨折|断了|脱臼|错位|掉出来|肿[^。！？]{0,8}(?:发热|发烫|发红)|撞到?头|发烧|中暑|过敏|想死|自杀|不想活/i,
];

const CLAUSE = /[.,!?~…]|근데|그런데|하지만|그래도|그래서|는데|거든요?|[았었였했셨잤]고|\bbut\b|\bso\b|けど|から|但|所以|，|。/i;
const SLEEP = /잤|잠|자고|\bsle(?:ep|pt)|寝|睡/i;
/** 오늘 이야기가 아닌 시간 — "화요일엔 늘 30분밖에 못 해요 · 내일은 40분뿐이에요" 로 오늘 운동을 줄이자고 하지 않는다 */
const NOT_NOW = /(?:[월화수목금토일]요일|평일|주말|매번|매일|항상|맨날|평소|내일|모레|다음\s?(?:주|번|날)|\bevery\b|\balways\b|\btomorrow\b|\busually\b|\bon (?:mon|tues|wednes|thurs|fri|satur|sun)days?\b|毎日|いつも|明日|平日|週末|每天|总是|明天|平时|周[一二三四五六日末])/i;
const NOW = /오늘|지금|방금|\btoday\b|right now|今日|今(?!天)|今天|现在/i;
/** 말한 시간(분) — "40분밖에 없어요 · 한 시간 안에 · only 30 min · 40分しか · 只有40分钟". 유산소 · 밥 · 잠 이야기의 시간은 아니다 — 그 시간 바로 앞뒤만 본다(긴 사연 어디엔가 '술' 이 있어도 40분은 40분이다, 12/25) */
function minutesOf(t: string): number | null {
  if (NOT_NOW.test(t) && !NOW.test(t)) return null;
  // 같은 마디 안에서만 — "네 시간밖에 못 잤거든요 근데 오늘 40분밖에 없고" 의 40분은 잠 이야기가 아니다
  const near = (m: RegExpMatchArray): string => {
    const end = m.index! + m[0].length;
    return `${t.slice(Math.max(0, m.index! - 14), m.index!).split(CLAUSE).pop()}${m[0]}${t.slice(end, end + 9).split(CLAUSE)[0]}`;
  };
  const own = (m: RegExpMatchArray | null): RegExpMatchArray | null => (m && !FOOD.test(near(m)) && !CARDIO.test(near(m)) && !SLEEP.test(near(m)) ? m : null);
  const m = [...t.matchAll(/(\d{1,3})\s?분\s?(?:밖에|만(?!에|\s?(?:쉬|더))|안에|안으로|컷|이면|뿐|(?:정도\s?)?남(?:았|음|는|은))/g)].map(own).find(Boolean)
    ?? own(t.match(/\b(?:only|just)\b.{0,10}?\b(\d{1,3}) ?min/i)) ?? own(t.match(/(\d{1,3})分(?:しか|だけ|以内)/)) ?? own(t.match(/(?:只有|只剩|只能练)\s?(\d{1,3})\s?分钟/));
  const hour = own(t.match(/(?:한|1)\s?시간\s?(?:밖에|만(?!에)|안에|안으로|뿐)|\b(?:only|just)\b.{0,10}\b(?:an|1|one) hour|1時間(?:しか|だけ|以内)|(?:只有|只剩)(?:一|1)个?小时/i));
  const n = m ? Number(m[1]) : hour ? 60 : NaN;
  return n >= 8 && n <= 90 ? n : null;
}

/** 가족 · 친구가 아프다는 말에 회원의 오늘 운동을 바꾸는 버튼이 떴다(12/25) — "친구가 밀어서 어깨가 아파요" 는 회원 이야기라 사람 바로 뒤에 부위가 오거나 옮긴 말(아프대요)일 때만 */
const OTHER = [
  /(?:^|[^가-힣])(?:제\s?|우리\s?|내\s?)?(?:친구|동생|형|누나|오빠|언니|엄마|아빠|어머니|아버지|부모님|할머니|할아버지|남편|아내|와이프|여자\s?친구|남자\s?친구|여친|남친|아들|딸|동료|선배|후배|동기|선임|후임)(?:이|가|은|는|께서|도|의|네)?\s?(?:(?:요즘|요새|오늘|어제|자꾸|계속|좀|많이|오른쪽|왼쪽)\s?){0,3}(?:어깨|무릎|허리|손목|발목|팔꿈치|고관절|목|디스크|오십견)/,
  /(?:^|[^가-힣])(?:친구|동생|형|누나|오빠|언니|엄마|아빠|어머니|아버지|부모님|할머니|할아버지|남편|아내|와이프|여자\s?친구|남자\s?친구|여친|남친|아들|딸|동료|선배|후배|동기|선임|후임)[^.!?]{0,24}(?:아프(?:대|시대|시다|다네|신데)|아파하|다쳤(?:대|다네)|다치셨)/,
  /\bmy (?:friend|brother|sister|mom|mum|mother|dad|father|wife|husband|girlfriend|boyfriend|son|daughter|co-?worker)(?:'s)?\b(?![^.!?]*\bmy (?:shoulder|back|knee|wrist|ankle|elbow|hip|neck)\b)/i,
  /(?:友達|弟|妹|兄|姉|母|父|妻|夫|彼女|彼氏|息子|娘)(?:さん|ちゃん)?[がはの][^。！？]{0,8}(?:肩|膝|ひざ|腰|手首|足首|肘|首)/,
  /(?:朋友|弟弟|妹妹|哥哥|姐姐|妈妈|爸爸|奶奶|爷爷|老婆|老公|女朋友|男朋友|儿子|女儿|同事)(?:的|说)?[^。！？]{0,6}(?:肩|膝|腰|脖|手腕|脚踝)/,
];
const ME = /(?:^|\s)(?:저도|나도|제가|내가|저는|나는)\s/;

/** 이 말에서 오늘 운동에 이을 것 — 없으면 null */
/**
 * 가슴 · 숨 · 쓰러짐. 데이터 동의를 묻기 전에 앱이 바로 답하는 말(12/30 시뮬레이션: 식은땀이 난다는 첫 질문에 긴 동의 창이 먼저 떴고, 거절하면 119 안내도 없었다).
 * 동의한 사람의 말은 지금처럼 서버가 가린다(coach/intent.ts). 자극 · 근육통 이야기는 뺀다.
 */
const ALARM = /(?:가슴|흉부|심장|명치)(?:이|은|도|에|쪽이?)?\s?(?:너무|좀|계속|자꾸|갑자기|막)?\s?(?:통증|아프|아파|아픈|조이|조여|답답|쥐어짜|뻐근|압박)|흉통|숨\s?(?:이|을)?\s?(?:안\s?쉬|못\s?쉬|막히|막혀)|호흡\s?곤란|실신|기절|식은땀|정신을?\s?(?:잃|놓)|쓰러(?:질|졌|지)/;
const MUSCLE = /근육통|알이?\s?(?:배|뱄|배겼)|자극|펌핑/;
export const alarmFirst = (text: string): boolean => ALARM.test(text) && !MUSCLE.test(text);

export function askOf(text: string): CoachAsk | null {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!t || URGENT.some((r) => r.test(t)) || (OTHER.some((r) => r.test(t)) && !ME.test(t))) return null;
  type Hit = { at: number; end: number; k: 'part' | 'pain' | 'well'; j?: Joint };
  const hits: Hit[] = [];
  // 앞에서 잡은 자리는 ■ 로 덮어 뒤 규칙이 다시 잡지 않게 한다(손목 → 목, 안 아파요 → 아파)
  let rest = t;
  const take = (re: RegExp, k: Hit['k'] | null, j?: Joint) => {
    rest = rest.replace(re, (m: string, ...a: unknown[]) => {
      const at = a.find((x) => typeof x === 'number') as number;
      if (k) hits.push({ at, end: at + m.length, k, j });
      return '■'.repeat(m.length);
    });
  };
  take(SKIP, null);
  take(WELL, 'well');
  // '(테니스 · 골프) 엘보' 는 부위이면서 아픔이라 아픔을 먼저 본다(부위는 원문에서)
  const pains: Hit[] = [];
  if (!(NOT_JOINT.test(t) && !/관절|시큰|찌릿|삐/.test(t))) {
    rest.replace(PAIN, (m: string, ...a: unknown[]) => {
      const at = a.find((x) => typeof x === 'number') as number;
      if (STIFF.test(m) && !STIFF_AT.test(t.slice(Math.max(0, at - 14), at))) return m;
      if (!WEAK.test(m) || !/(?:운동|기구|동작|자세|머신|종목)[^.!?]{0,8}$/.test(t.slice(Math.max(0, at - 14), at))) pains.push({ at, end: at + m.length, k: 'pain' });
      return m;
    });
  }
  for (const [j, re] of PART) take(re, 'part', j);
  hits.push(...pains);
  hits.sort((a, b) => a.at - b.at || (a.k === 'part' ? -1 : 1));

  const pain = new Set<Joint>();
  const healed = new Set<Joint>();
  let wait: Joint[] = [];
  /** 바로 앞에서 '아팠다' 고 한 부위 — 뒤에 "오늘은 괜찮아요 · 이제 안 아파요" 가 부위 없이 오면 그곳이 나은 것이다(12/25) */
  let past: Joint[] = [];
  hits.forEach((h, i) => {
    if (h.k === 'part') { wait.push(h.j!); return; }
    // 앞에 부위가 없으면 바로 뒤의 부위("아픈 무릎 빼고")
    if (!wait.length) { const n = hits[i + 1]; if (n?.k === 'part' && n.at - h.end <= 4) wait = [n.j!]; }
    if (h.k === 'well' && !wait.length) past.forEach((j) => { pain.delete(j); healed.add(j); });
    for (const j of wait) (h.k === 'pain' ? pain : healed).add(j);
    past = h.k === 'pain' && /아팠|다쳤었|삐었었/.test(t.slice(h.at, h.end + 2)) ? wait : [];
    wait = [];
  });
  pain.forEach((j) => healed.delete(j));
  const sick = SICK.test(t);
  // "목감기 때문에 목이 아파요" 의 목은 관절이 아니다
  if (sick) pain.delete('neck');
  const out: CoachAsk = {
    pain: JOINTS.filter((j) => pain.has(j)),
    healed: JOINTS.filter((j) => healed.has(j)),
    mins: minutesOf(t),
    // 열 · 감기면 '가볍게' 가 아니라 쉬는 날이다 — 버튼을 띄우지 않는다
    light: !sick && TIRED.test(t),
  };
  return out.pain.length || out.healed.length || out.mins != null || out.light ? out : null;
}

/** 마지막 질문 앞에 회원이 한 말들(오래된 것부터) — 조금 전에 위기 · 섭식 이야기를 했는지 본다 */
export const saidBefore = (chat: readonly { role: string; content: string }[]): string[] =>
  chat.filter((m) => m.role === 'user').slice(0, -1).slice(-10).map((m) => m.content.replace(/\s+/g, ' '));

/**
 * 이 말 아래에 운동 버튼을 띄울 것 — 정해 둔 안내(위기 · 섭식 · 약 …, coachCare)로 답하는 말에는 띄우지 않는다.
 * 조금 전에 그런 말을 했을 때도: "죽고 싶어요" 다음의 "40분밖에 없어요" 에 코치는 괜찮은지부터 묻는데 아래에는 [40분 안에] 가 붙어 있었다(12/25).
 * 버튼(CoachTune)과 코치에 보내는 값(coachToday)이 같이 쓴다.
 */
export const tuneAsk = (text: string, at: number | undefined, before: readonly string[] = []): CoachAsk | null =>
  // 종목의 자세를 물은 말에는 [어깨 피해서] 를 띄우지 않는다(1/1 의견 "어깨 안 빼도 됨") — 코치가 그 종목에서 볼 것을 답한다(formPain.ts)
  (careKind(text) || careAfter(before) || formAsk(text) ? null : askToday(text, at));

/** 이 답까지 회원이 한 말들(오래된 것부터, 마지막이 이 답의 질문) — list 는 화면 순서(새것부터), i 는 그 답의 자리 */
export const saidUntil = (list: readonly { role: string; content: string }[], i: number): string[] =>
  list.slice(i + 1).filter((m) => m.role === 'user').slice(0, 11).map((m) => m.content.replace(/\s+/g, ' ')).reverse();
/**
 * 몸이 안 좋다 · 다쳤다 · 병 · 약 · 시간이 없다는 말 — 넓게 잡는다. askOf 는 부위와 몇 분인지를 읽어야 해서 "햄스트링이 아픈데" ·
 * "시간이 별로 없어요" 를 놓쳤고, "무릎이 아파요" 다음의 "그럼 스쿼트 대신 뭐 해요?" 에 루틴을 통째로 바꾸는 버튼이 떴다(12/28 검수).
 * 잘못 걸려도 잃는 것은 버튼 하나다(글은 그대로 보인다).
 */
const UNWELL: readonly RegExp[] = [
  // 아픈 곳 · 다친 것
  /아프|아파|아픈|아픕|아팠|통증|쓰라(?!던)|저리|저려|저릿|찌릿|쑤시|쑤셔|결리|결려|뻐근|뻣뻣|욱신|시큰|시[려리](?:[요고네]|워)|삐끗|삐었|삐어서|삔|접질|접지[르렀]|다쳤|다쳐|다치|다친|부상|재활|수술|골절|깁스|염증|부었|부어|부딪|타박|멍이\s?(?:들|있)|인대|파열|불편|안\s?좋|물\s?찼|꺾였|꺾인|꺾여서|뭉[쳐쳤친]|묵직(?!한\s?(?:자극|느낌|펌핑))/i,
  /(?:근육|두|편두|복|요|치|생리|신경|관절)통(?:[^가-힣]|[이은을도]|$)|(?:관절|근막|건초|힘줄|인대|활액낭|점액낭|장|위|방광)염|담\s?(?:이\s?)?(?:걸|왔|들|온|올)|쥐가?\s?(?:나|났)|무리가?\s?(?:가[는요]|간|왔)|(?:허리|어깨|무릎|발목|손목|골반)[가이]?\s?(?:나갔|빠졌|나간)|(?:팔|어깨|다리|고개)[^.!?]{0,8}안\s?올라가|피가\s?(?:나|났)|(?:물리|도수)\s?치료|한의원|(?:고개|목|팔|다리|허리)[를을가이]?\s?(?:못|안)\s?(?:돌[리려아]|들[겠어]|펴|굽)/i,
  // 몸 상태 · 병
  /어지러|어지럽|핑\s?돌|현기증|캄캄|식은땀|쓰러(?!스)|기절|메스꺼|울렁|토할|토했|토\s?나|구토|구역질|숨이\s?(?:차|막|안)|숨쉬기|두근(?:거|두근|대(?!신))|(?:^|[^가-힣])열이?\s?(?:나|있|펄)|고열|미열|감기|몸살|독감|코로나|숙취|(?:^|[^가-힣])술\s?(?:을|먹|마|깨)|임신|출산|생리|체했|체한|체기|설사|배탈|기운이?\s?없|천근만근|무기력/i,
  /병원|의사|진단\s?(?:을\s?)?받|디스크|협착|혈압|혈당|당뇨|천식|심장|빈혈|갑상선|테니스\s?엘보|골프\s?엘보/i,
  /(?:^|[^가-힣])약(?:을|은|이\s|\s?먹|\s?때문)|복용|주사|스테로이드|클렌|이뇨제|진통제|소염제|항생제|수면제|타이레놀|이부프로펜|피임약|위고비|마운자로|삭센다|오젬픽|영양제\s?부작용/i,
  // 힘이 빠진다 — 운동하다 지친 것일 수도 있지만 몸의 신호일 수도 있다
  /힘이?\s?(?:(?:쭉|쏙|확|자꾸|계속|너무|막)\s?)?빠[지져진질]|물건[을도]?\s?(?:자꾸\s?)?(?:놓|떨[어궈])/,
  // 임신 · 출산 · 검진을 돌려 말하는 것("저 이제 16주차예요" · "安定期に入りました", 12/28). '운동 12주차예요' 가 걸려도 잃는 것은 버튼 하나다
  /(?:저|나|제가|이제|벌써|지금|어느새)[는은]?\s?(?:(?:이제|벌써|지금|막|딱)\s?){0,2}\d{1,2}\s?주\s?차(?:예요|에요|이에요|입니다|인데|이라|라서|라\s|임|거든|됐|되|들어)|안정기|입덧|만삭|막달|태동|산모|조리원|임산부|제왕\s?절개|모유|(?:아기|아이|애|둘째|셋째)[를을가도]?\s?(?:낳|가[졌지]|생겼|배)|검진|검사\s?결과|시술|폐경|갱년기/i,
  /\bi'?m expecting\b(?! (?:to|more|a|some|the|that|better|it)\b)|trimester|\d{1,2} weeks (?:along|pregnant)|baby bump|due date|post-?partum|breast-?feed\w*|c-section|gave birth|had a baby|menopaus\w*|check-?up|blood test|test results?|meniscus|prescri\w*/i,
  /安定期|つわり|臨月|産休|妊[婦娠活]|マタニティ|お腹の(?:子|赤ちゃん)|出産|産後|授乳|帝王切開|更年期|健診|検診|診断|先生に(?:言|止)|怀(?:孕|上|了)|孕[期妇吐中晚早]|产[检后假]|预产期|剖腹|剖宫|哺乳|喂奶|显怀|体检|更年期|做过手术|开过刀/i,
  // 시간 · 피로
  /바쁘|바빠|바빴|시간(?:이|도|은)?\s?(?:(?:되게|너무|진짜|정말|많이|별로|좀|거의|얼마)\s?)?(?:없|부족|모자|빠듯|촉박|안\s?[나되돼])|금방\s?(?:나가|가야|끝)|빨리\s?(?:끝|가야|나가)|짧게|잠깐(?:만)?\s?(?:하|할)|야근|급해|급하|피곤|지쳤|지쳐|못\s?잤|밤\s?새|밤을\s?새|잠을?\s?(?:못|거의|한숨)|힘들어\s?죽/i,
  /\b(?:hurts?|hurting|pain(?:ful)?|sore|ach(?:e|es|ing)|injur\w*|strain\w*|sprain\w*|tweaked|tore|torn|pulled (?:a|my)|dizz\w*|light-?headed|faint\w*|nause\w*|vomit\w*|threw up|fever|sick|ill|flu|covid|surgery|pregnan\w*|hang-?over|hungover|medication|meds|steroids?|clen(?:buterol)?|trt|testosterone|doctor|busy|tired|exhausted|achy|cranky|twinge\w*|physio\w*)\b/i,
  /\b(?:head|stomach|back|tooth)-?\s?aches?\b|migraine|tend[io]n[io]tis|arthrit\w*|bursitis|fasciitis|sciatica|herniat\w*|rotator cuff|slipped dis[ck]|asthma|diabet\w*|blood pressure|hypertension|pain ?killers?|ibuprofen|tylenol|advil|ozempic|wegovy|mounjaro|semaglutide|tirzepatide|on my period|have a cold|caught a cold|not feeling (?:well|good|great)|swollen|cramp\w*|barely slept|didn'?t sleep|no sleep|flar(?:e[sd]?|ing)[- ]?up|(?:rolled|twisted) (?:my|an|the) |(?:pinched|trapped) nerve|(?:threw|thrown) (?:out )?my |wiped out|worn out|burn(?:t|ed) out|\b(?:feel\w*|been|am|i'?m|so|bit|really|pretty) run[- ]down/i,
  /\b(?:bad|stiff|numb|tight|bum) (?:lower )?(?:back|knees?|shoulders?|hips?|wrists?|elbows?|ankles?|neck|hamstrings?|joints?)\b|\b(?:back|knees?|shoulders?|hips?|wrists?|elbows?|ankles?|neck|hamstrings?|joints?|hands?|calf|calves)\b[^.!?]{0,18}\b(?:bad|stiff|numb|off|clicks?|clicking|pops|popping|uncomfortable|acting up|bother\w*|killing)\b/i,
  /short on time|pressed for time|(?:no|not much|not enough|little|limited) time|(?:don'?t|do not|didn'?t) (?:really )?have (?:much |enough |a lot of |any )?time|in a (?:hurry|rush)|quick (?:workout|session|one)/i,
  /痛|疼|けが|怪我|ケガ|捻挫|違和感|しびれ|痺れ|腫れ|つっ(?:た|て)|つり(?:ま|そう)|攣|[膝腰肩首肘](?:が|の調子が)悪|ヘルニア|めまい|フラフラ|ふらふら|吐|気持ち悪|気分が悪|体調|熱が|熱っぽ|風邪|手術|妊娠|生理|病院|薬|貧血|血圧|だる|疲れ|しんど|二日酔|寝不足|寝違え|寝て(?:な|ませ)|時間(?:が|も|は)?(?:な(?!ら)|ありま|少|足り)|急いで|忙し|ぎっくり|(?:腱鞘|関節|筋膜|滑液包)炎|[四五]十肩|肉離れ|ひねっ|くじ[いき]|整骨|接骨|リハビリ|(?:眠|寝|寝ら)れ(?:な|ま)|[肩腕首膝腰][^。！？]{0,4}上が(?:らな|りませ)/i,
  /晕|受伤|扭伤|拉伤|抽筋|发麻|麻木|肿|发烧|感冒|生病|恶心|怀孕|例假|月经|医院|医生|吃药|止痛药|司美格鲁肽|减肥针|血压|血糖|糖尿病|椎间盘|宿醉|没睡|睡(?:得|眠)?(?:很|太|特别|有点)?(?:差|不好|少)|拉肚子|(?:腰|膝盖?|肩膀?|背|脖子|手腕|脚踝|髋|肘|关节|身体)[^。！？]{0,3}不(?:太|怎么)?(?:好|舒服|行)|没(?:有)?时间|时间(?:不多|有限|不够|很少|很紧)|赶时间|(?:很|太|好|有点|特别)[忙累]|闪(?:了|到)?腰|腰[^。！？]{0,3}闪|落枕|崴|扭了|抻[到着了]|熬夜|没(?:有|什么)?(?:力气|劲)|乏力|(?:腱鞘|关节|肩周|滑囊|筋膜|肌腱)炎|劳损|理疗|康复/i,
];
/**
 * 위에 걸리지만 몸 이야기가 아닌 말 — 보기 전에 지운다. 기본 루틴에 있는 '힙쓰러스트'(쓰러) · '이두근'(두근) 을 물은 답에 버튼이 하나도 안 떴다(12/28 검수).
 * 여기 넣는 것은 그 말만으로 뜻이 분명한 것만. 같은 줄에 아프다는 말이 또 있으면 그 말에 걸린다.
 */
/** 몸의 이름이 들어 있어도 아프다는 뜻이 아닌 관용구 — 관절 · 부위를 보는 그물(jointTalk · askOf)에서도 지운다 */
const IDIOM = /발목(?:을|만)?\s?잡(?!아\s?당|히는\s?느낌)|\b(?:is|was|it'?s|that'?s|such) (?:such |just |really |kind of |kinda )?(?:a )?(?:real |total |huge |royal |right )?pain in the (?:neck|butt|arse|ass|backside)\b(?! (?:when|after|during|that|every|while))|\b(?:can'?t|cannot|can not) stomach\b|\bmind-?\s?numbing|\blooks? (?:so |really |pretty |kinda )?sick\b|骨が折れる(?!音|よう|かと)/gi;
const HARMLESS = /일부러|부러[워웠운우]|부럽|\bcan'?t stand (?!up\b|straight|on\b|still|for\b|long|properly|without|any|after|right|now|or\b|and\b)|쓰러스[트터]|이쑤시개|[이삼]두근|진열|만약|약\s?이\s?주|스트랩\s?감기|다치지\s?않(?:게|고|으려면)|부상\s?(?:없이|예방|방지|걱정)|예방|(?:헬스장|체육관|기구|머신|랙|벤치)[가이은는도]?\s?(?:(?:너무|늘|항상|맨날)\s?)?바[쁘빠][가-힣]*|\b(?:bench|rack|gym|machine|cable|station|bar|equipment|spot)s?\b[^.!?]{0,14}\bbusy\b|\btired of\b|\b(?:avoid|prevent)(?:ing)? (?:an? )?injur\w*|without (?:getting )?injur\w*|\bhow sore\b|\bill (?=skip|do|try|go|add|use|take|start|keep|swap)|\ba little time left\b|[だわ]けが|息[^。！？]{0,4}吐|筋肉痛が来な|不受伤|避免受伤|防止受伤|(?:무게|중량|횟수|개수|기록)[가이는은도]?\s?(?:(?:잘|더|영|전혀|계속|자꾸|\d+\s?주\s?째)\s?){0,2}안\s?올라[가-힣]*|(?:쉬는\s?시간|휴식(?:\s?시간)?|가동\s?범위|그립|보폭)[을를은이가도]?\s?(?:(?:좀|더|너무)\s?)?짧[가-힣]*|자세[가는도]?\s?(?:(?:좀|너무|아직|자꾸)\s?)?안\s?좋[가-힣]*|\bsick of\b|\b(?:back|legs?|chest|arms?|shoulders?|push|pull|upper|lower) days?\b|\b(?:hips?|back|butt|glutes|elbows?|heels?|feet|foot|hands?)\b[^.!?]{0,14}\b(?:com|lift|ris|rais|fly|pop)\w* (?:up )?off\b|练[^。！？,，]{0,6}没(?:有|什么|啥)?感觉(?!了)|(?:胸|背|臀部?|肩|二头|三头|腹肌|肌肉)[^。！？]{0,3}没(?:有|什么|啥)?感觉(?!了)|(?:器械|架子?|机器|健身房|位置)[^。！？]{0,3}(?:很|太|好|有点|特别)?忙/gi;
const unwell = (text: string): boolean => { const t = text.replace(IDIOM, ' ').replace(HARMLESS, ' '); return [...UNWELL, ...URGENT].some((r) => r.test(t)); };
/**
 * 이 질문에 준 답 아래에 루틴을 바꾸는 버튼(CoachNext)을 띄워도 되나(12/28).
 *  · 위기 · 섭식 · 약 이야기에 준 답과 그 바로 뒤의 답에는 띄우지 않는다(위와 같은 까닭)
 *  · 아픈 곳 · 시간을 말했으면 '운동 조절'이 오늘만 바꾼다. 하루 아픈 것으로 루틴을 통째로 바꾸게 권하지 않는다.
 *    바로 앞 세 마디까지 본다 — "그럼 스쿼트 대신 뭐 해요?" 는 그 앞의 "무릎이 아파요" 에 이어진 말이다
 */
export const planAsk = (text: string, before: readonly string[] = []): boolean =>
  !careKind(text) && !careAfter(before) && ![text, ...before.slice(-3)].some((x) => { const t = x.replace(IDIOM, ' '); return unwell(x) || jointTalk(t) || !!askOf(t) || !!careKind(x); });

/** 오늘 한 말에서만 — 며칠 전에 한 말(시각이 없는 옛 대화 포함)로는 오늘 운동을 바꾸자고 하지 않는다 */
export const askToday = (text: string, at: number | undefined, now: number = Date.now()): CoachAsk | null =>
  (at != null && careDay(at) === careDay(now) ? askOf(text) : null);

/**
 * 조금 전에 위기 · 섭식 · 알레르기 반응 · 쓰러질 것 같다는 말을 했다 — 코치 창도 담기 줄도 꺼내지 않는다(12/29 검수).
 * "죽고 싶어" 다음에 식단 탭에서 "제게 말씀하신 식사, 담을까요?" 가 뜨면 안 된다. said = 회원이 한 말들(오래된 것부터)
 */
export const quietAfter = (said: readonly string[]): boolean =>
  !!careAfter(said) || said.slice(-3).some((x) => !!careKind(x) || THREW.test(x) || URGENT.some((r) => r.test(x.replace(HAS_ALLERGY, ' '))));
/** '새우 알레르기 있어요' 는 급한 말이 아니라 알려 주는 말이다 — 못 먹는 음식에 넣을지 묻는다 */
const HAS_ALLERGY = /알레르기(?:가|는|도)?\s?(?:있|이[에예야]|예요|야|임|체질)|\ballergic to\b|\b(?:have|has) an? [a-z ]{0,16}allergy\b|アレルギー(?:が|は|も)?(?:ある|あり|です|持ち)|对[^，。,.]{1,10}过敏/gi;
const THREW = /토했|토하|토해(?!\s?내)|구토|\b(?:threw|throw(?:ing|n)?) up\b|\bvomit|\bpuk(?:ed|ing)\b|吐い|吐き|嘔吐|呕吐|吐了/i;
let lastChat: unknown = null;
let lastQuiet = false;
/** 같은 대화면 다시 재지 않는다 — 말풍선마다 부른다 */
export function quietChat(chat: readonly { role: string; content: string }[]): boolean {
  if (chat !== lastChat) { lastChat = chat; lastQuiet = quietAfter(chat.filter((m) => m.role === 'user').slice(-10).map((m) => m.content)); }
  return lastQuiet;
}
const HURTS = /아파|아프|아픈|통증|다쳤|저려|쑤셔|불편|안\s?좋아|\b(?:hurts?|pain|sore|injur\w*)\b|痛|疼/i;
/**
 * 운동을 넣고 빼 달라는 말을 앱이 바로 받아도 되나(services/coachAnswer.ts). 앱이 받으면 그 말은 서버까지 가지 않는다.
 * "벤치프레스 빼줘. 어지러워서 쓰러질 것 같아" 를 앱이 받으면 뒤의 말에 아무도 답하지 않는다(12/29 검수) —
 * 몸 이야기가 있거나 못 알아들은 말이 하나라도 남으면 코치에게 보낸다. 담기 줄은 말풍선 아래에 그대로 있다.
 */
export const appMay = (text: string, before: readonly string[], m: HeardMove | null): boolean =>
  !!m && !m.rest && !HURTS.test(text) && planAsk(text, before);
