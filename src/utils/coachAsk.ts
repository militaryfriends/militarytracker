/**
 * 코치에게 한 말 → '운동 조절'(12/25). "무릎 아픈데 오늘 뭐 해요?" 라고 물은 사람에게 답만 주고 끝내면 오늘 운동은 그대로다.
 * 답 아래에 [무릎 피해서] 버튼을 띄워 그 자리에서 오늘 운동까지 바꾸게, 말에서 아픈 곳 · 나은 곳 · 시간 · 컨디션을 찾는다.
 * AI 를 부르지 않고 기기 안에서만 본다. 버튼은 틀리게 뜨는 것이 안 뜨는 것보다 나쁘니 확실한 말만 잡는다.
 * 순수 함수 — Hermes 에서도 돌게 뒤돌아보기(lookbehind)는 쓰지 않는다.
 */
import { JOINTS, type Joint } from '../data/joints';
import { careDay } from './todayFit';

export interface CoachAsk { pain: Joint[]; healed: Joint[]; mins: number | null; light: boolean }

/** 부위 낱말(한 · 영 · 일 · 중). 손목 · 발목이 '목' 에, 手首 · 足首 가 '首' 에 걸리지 않게 먼저 지운다 */
const PART: [Joint, RegExp][] = [
  ['wrist', /손목|\bwrists?\b|手首|手腕/gi], ['ankle', /발목|\bankles?\b|足首|脚踝|脚腕/gi],
  ['shoulder', /어깨|회전근개|\bshoulders?\b|\brotator cuff\b|肩/gi], ['elbow', /팔꿈치|(?:테니스|골프)\s?엘보|\belbows?\b|肘|ひじ/gi],
  ['back', /허리|\b(?:lower )?back\b|腰/gi], ['hip', /고관절|사타구니|서혜부|\bhips?\b|\bgroin\b|股関節|髋/gi],
  ['knee', /무릎|\bknees?\b|膝|ひざ/gi], ['neck', /(?:^|[\s,.!?])목(?=이|은|도|에|뒤|\s|$)|\bneck\b|首|脖子|颈/gi],
];
/** 아프지 않다 · 나았다 — 아프다보다 먼저 본다 */
const WELL = /안\s?아(?:파(?!질)|픈데|픕|프네|프다|프고|팠)[가-힣]*|아프지\s?않(?:아|네|다|은데|습|고)[가-힣]*|통증[이은도]?\s?(?:(?:이제|다|싹|완전히)\s?)*(?:없어|사라|가셨|없네|없습)[가-힣]*|(?:다|완전히|싹|이제|이젠)\s?나았[가-힣]*|회복\s?(?:됐|되었|했)[가-힣]*|(?:이제|이젠|많이)\s?괜찮(?:아(?!지)|네|습|은데)[가-힣]*|괜찮아졌[가-힣]*|(?:doesn'?t|does not|don'?t|no longer) (?:really )?hurts?(?: any ?more| now)?|pain (?:is |has )?(?:all |totally )?(?:gone|went away|disappeared)|(?:fully |completely |all )?(?:healed|recovered)|痛く(?:ない|なくな)[ぁ-ん]*|痛み(?:が|は)?(?:もう)?(?:なくな|消え)[ぁ-んっ]*|治(?:りました|った)|(?:不|没)(?:再)?(?:疼|痛)了?|(?:疼痛?|痛)?(?:已经)?(?:好了|恢复了|消失了)/gi;
/** 아프다는 말이 아닌 것 — 예방 · 가정 · 묻기 */
const SKIP = /에\s?안\s?좋[가-힣]*|안\s?아(?:프게|프려면|프면|플|파질)[가-힣]*|아프지\s?않(?:게|으려면|도록)|아픈\s?(?:데|곳|부위)[가-힣]{0,2}\s?(?:딱히|전혀)?\s?없[가-힣]*|(?:통증|부상)[이은을의]?\s?(?:없이|예방|방지|위험|걱정|안\s?(?:당|나))[가-힣]*|아플까\s?봐|(?:avoid|prevent)\w*(?: an?| any)? (?:injur\w*|pain)|without pain|(?:怪我|ケガ)の?(?:予防|防)|预防(?:受伤|损伤)/gi;
const PAIN = /아[파픈픕픔]|아프|아플|아팠|통증|시큰|찌릿|쑤[시셔신]|욱신|삐었|삐끗|접질|결[려리]|저[려리린]|다쳤|다친|불편|안\s?좋|땡[겨기긴]|부었|파열|염좌|건초염|(?:안|덜)\s?나[았아]|낫지\s?않|담(?:이)?\s?(?:걸|왔|들)|(?:테니스|골프)\s?엘보|디스크|\bhurt(?:s|ing)?\b|\bpain(?:ful)?\b|\bach(?:e|es|ing)\b|\bsore\b|\binjured\b|\bsprained\b|痛|違和感|捻挫|疼|扭伤|扭到|受伤|不舒服/gi;
/** 부위 바로 뒤에서만 아픔으로 보는 말 — "어깨 운동 기구가 불편해요" 는 어깨가 아닌 기구 이야기다 */
const WEAK = /^(?:불편|안\s?좋|땡)/;
/** 근육통 · 배탈 · 감기는 관절 이야기가 아니다 */
const NOT_JOINT = /근육통|알\s?배|soreness|\bdoms\b|筋肉痛|酸痛/i;
const SICK = /감기|몸살|독감|코로나|두통|복통|설사|체했|토할|어지러|열이?\s?(?:나|있|\d)|3[7-9]\s?도|fever|flu\b|a cold|nause|dizzy|風邪|発熱|熱が|めまい|感冒|发烧|头晕/i;
const TIRED = /컨디션|몸이?\s?(?:무거|찌뿌|처지|안\s?좋)|못\s?(?:잤|자고)|밤을?\s?(?:샜|새)|잠을?\s?(?:거의|설|못)|수면\s?부족|너무\s?피곤|\bslept\b.{0,12}\b[1-5] ?h|didn'?t sleep|no sleep|exhausted|寝不足|しか寝て|体が重い|体調が悪|没睡(?:好|着)|只睡了|熬夜|身体(?:很|好)?(?:重|累)/i;
const FOOD = /먹|마시|음식|식단|칼로리|\beat|\bfood|食べ|食事|吃|食物/i;
const CARDIO = /유산소|걷|걸어|러닝|런닝|달리|뛰|자전거|사이클|계단|\bcardio\b|\bwalk|\brun(?:ning)?\b|有酸素|ウォーキング|走|有氧|跑步/i;

/**
 * 운동을 이어 갈 때가 아닌 말 — 코치가 119 · 진료 · 상담을 안내하는 자리다. "가슴이 조이고 왼쪽 어깨가 아파요" 의 119 안내 아래에
 * [어깨 피해서] 버튼이 붙던 것(12/25). 하나라도 있으면 시간 · 컨디션까지 아무 버튼도 띄우지 않는다. 넓게 잡아도 잃는 것은 버튼 하나다.
 */
const URGENT = [
  // 가슴 · 숨 · 정신 — '가슴 운동하면 어깨가 아파요' 는 가슴이 아픈 것이 아니라 바로 붙은 말만 본다
  /(?:가슴|흉부|심장|명치)(?:이|은|도|에|쪽이?)?\s?(?:너무|좀|계속|자꾸|갑자기|막)?\s?(?:통증|아프|아파|아픈|아픕|아팠|조이|조여|답답|쥐어짜|뻐근|두근|쿵쾅|압박|타는)|흉통/i,
  /숨\s?(?:이|을)?\s?(?:안|못|막|차|가쁘|가빠)|숨\s?쉬|호흡\s?곤란|과호흡|실신|기절|정신을?\s?(?:잃|놓)|정신이\s?(?:혼미|흐)|쓰러|어지러|어질|발작|의식/i,
  // 신경 · 못 쓰는 다리 · 부러짐(파열 · 수술처럼 이미 진단받은 것은 그 부위를 피하는 게 맞아 뺐다)
  /마비|감각이?\s?(?:없|둔|이상)|어눌|소변|대변|오줌|(?:다리|팔|손|발|한쪽)[^.!?]{0,8}힘이?\s?(?:안\s?들어|빠지|빠져|풀리|풀려|없)/i,
  /뚝\s?(?:소리|하|끊)|부러|골절|탈[구골]|(?:어깨|팔|팔꿈치|손목|손가락|무릎|고관절|발목)[이가]?\s?(?:또\s?|다시\s?)?빠[졌지진질]/i,
  /못\s?(?:걷|걸|움직|펴|굽|디디)|걷지\s?못|움직이지\s?(?:못|않)|걸을\s?수\s?(?:가\s?)?없|머리[를에가]?[^.!?]{0,8}(?:부딪|박았|박고|찧|맞았|맞고|다쳤)/i,
  // 열 · 더위 · 알레르기 · 목이 붓는 것(관절이 아니다)
  /열이\s?(?:나|있|펄펄|심|\d)|고열|오한|(?:3[89]|4[0-2])\s?도|열사병|일사병|탈진|더위\s?(?:를\s?)?먹|알레르기|두드러기|(?:입술|혀|목구멍|(?:^|[\s,.!?])목)[이가도]?\s?(?:퉁퉁\s?)?(?:붓|부어|부었|부은|조이|조여)/i,
  /죽고\s?싶|죽어\s?버리|죽었으면|자살|자해|살기\s?싫|사라지고\s?싶|극단적/i,
  /\bchest (?:pains?|hurts?|aches?|(?:feels?|is) (?:tight|heavy))|tight(?:ness)? in my chest|\bheart (?:is )?(?:racing|pounding)|breath|\bfaint|passed out|black(?:ed|ing) out|dizz|\bnumb|paraly|seizure|can'?t (?:walk|move|stand|feel|bend|straighten|pee|urinate|control)|bladder|incontinen|\blegs? (?:feels?|are|is|went|gets?|getting|going) (?:so |really |very )?weak|weakness in my/i,
  /\bbroke\b|\bbroken\b|fractur|dislocat|\bpopp(?:ed|ing)\b|hit my head|concussion|\bfever|heat ?stroke|allerg|\bhives\b|suicid|kill myself|want to die|self[- ]?harm/i,
  /胸[がはも]?\s?(?:苦し|痛|締|しめつけ|圧迫)|動悸|息(?:が|苦|切れ)|呼吸|失神|気を失|倒れ|めまい|けいれん|麻痺|感覚が?な|力が入[らり]|(?:尿|おしっこ|便)[がを]?[^。！？]{0,4}(?:出な|出ま|漏れ|我慢でき)|歩け(?:な|ません)|動かせ(?:な|ません)|骨折|折れ|脱臼|頭を(?:打|ぶつ)|発熱|熱が|熱中症|アレルギー|じんましん|死にたい|自殺|消えたい/i,
  /胸(?:口|部)?(?:很|好|有点)?(?:闷|痛|疼|紧)|心慌|心悸|喘不|呼吸|头晕|晕倒|昏倒|抽搐|麻木|没(?:有)?(?:知觉|感觉)|瘫|使不上(?:力|劲)|(?:腿|脚)[^。！？]{0,4}(?:没力|无力|没劲|发软)|失禁|憋不住|尿不出|走不了|动不了|不能(?:走|动)|骨折|断了|脱臼|撞到?头|发烧|中暑|过敏|想死|自杀|不想活/i,
];

/** 말한 시간(분) — "40분밖에 없어요 · 한 시간 안에 · only 30 min · 40分しか · 只有40分钟". 유산소 · 밥 · 쉬는 시간은 아니다 */
function minutesOf(t: string): number | null {
  if (FOOD.test(t) || CARDIO.test(t)) return null;
  const m = t.match(/(\d{1,3})\s?분\s?(?:밖에|만(?!에|\s?(?:쉬|더))|안에|안으로|컷|이면|뿐)/) ?? t.match(/\b(?:only|just)\b.{0,10}?\b(\d{1,3}) ?min/i) ?? t.match(/(\d{1,3})分(?:しか|だけ|以内)/) ?? t.match(/(?:只有|只剩|只能练)\s?(\d{1,3})\s?分钟/);
  const n = m ? Number(m[1]) : /(?:한|1)\s?시간\s?(?:밖에|만(?!에)|안에|안으로|뿐)|\b(?:only|just)\b.{0,10}\b(?:an|1|one) hour|1時間(?:しか|だけ|以内)|(?:只有|只剩)(?:一|1)个?小时/i.test(t) ? 60 : NaN;
  return n >= 8 && n <= 90 ? n : null;
}

/** 이 말에서 오늘 운동에 이을 것 — 없으면 null */
export function askOf(text: string): CoachAsk | null {
  const t = text.replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!t || URGENT.some((r) => r.test(t))) return null;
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
  hits.forEach((h, i) => {
    if (h.k === 'part') { wait.push(h.j!); return; }
    // 앞에 부위가 없으면 바로 뒤의 부위("아픈 무릎 빼고")
    if (!wait.length) { const n = hits[i + 1]; if (n?.k === 'part' && n.at - h.end <= 4) wait = [n.j!]; }
    for (const j of wait) (h.k === 'pain' ? pain : healed).add(j);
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

/** 오늘 한 말에서만 — 며칠 전에 한 말(시각이 없는 옛 대화 포함)로는 오늘 운동을 바꾸자고 하지 않는다 */
export const askToday = (text: string, at: number | undefined, now: number = Date.now()): CoachAsk | null =>
  (at != null && careDay(at) === careDay(now) ? askOf(text) : null);
