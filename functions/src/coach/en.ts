/**
 * 코치 영어판(2026-12-05 다국어). 12/9 부터 음식은 일반 음식(한국 편의점 · 한국 전용 메뉴 제외 — ja.ts 와 같은 규칙).
 * 프롬프트 본체(캐시되는 고정부)는 한국어 그대로 두고, 질문마다 <lang>en</lang> 을 붙여 답만 영어로 받는다.
 * 여기에는 코드가 고르는 것들의 영어판을 둔다: 의도 분류 키워드, 안전 안내, 응원 · 경고 문장, 카드 단위 · 끼니 이름.
 * 승인 문장(응원 · 경고)은 한국어판의 뜻을 옮긴 것 — 대표 확인 전 초안.
 */

export type Lang = 'ko' | 'en' | 'ja' | 'zh';
export const langOf = (x: unknown): Lang => (x === 'en' || x === 'ja' || x === 'zh' ? x : 'ko');

/** 언어별 의도 분류 키워드 묶음 — EN(여기) · JA(coach/ja.ts) · ZH(coach/zh.ts)가 같은 모양 */
export interface LangKeys {
  CHEST: RegExp; MUSCLE_CTX: RegExp; EMERGENCY: RegExp[]; INJURY: RegExp; DOMS: RegExp; JOINT: RegExp;
  TARGET_FEEL: RegExp; LIFT_CTX: RegExp; AROUND: RegExp; SHARP: RegExp;
  /** 12/25 — 아프지 않다는 말 · 나았다는 말(g) · 감기 같은 몸 상태 · 그럼 뭘 하나 · 남은 시간 · 먹는 것 질문(intent.ts 같은 이름 참고) */
  NOT_HURT: RegExp[]; HEALED: RegExp; SICK: RegExp; ASKS_PLAN: RegExp; SHORT: RegExp; FOOD_ASK: RegExp;
  /** 앱 쓰는 법 · 고장 · 요금(intent.ts APP_ASK) */
  APP_ASK: RegExp;
  KEYS: Record<'diet' | 'workout' | 'progress' | 'motivation' | 'app', RegExp[]>;
  STRONG: Partial<Record<'diet' | 'workout' | 'progress' | 'motivation' | 'app', RegExp>>;
  SMALLTALK: RegExp; PARTS: [RegExp, string][]; RIGHT: RegExp; LEFT: RegExp;
}

// ─── 의도 분류(intent.ts 와 같은 자리, 영어) ─────────────────────────────

export const EN: LangKeys = {
  CHEST: /\b(chest|heart)\b.{0,20}\b(pain|hurts?|aching|tight(ness)?|pressure|squeez\w*)|\bheart\b.{0,10}\b(racing|pounding)|palpitation/i,
  MUSCLE_CTX: /\bmuscles?\b|\bsore(ness)?\b|\bbench\b|push-?ups?|\bdips?\b|\bfl(y|ies)\b|\bpump\b/i,
  EMERGENCY: [
    /can'?t breathe|cannot breathe|short(ness)? of breath|trouble breathing|hard to breathe/i,
    /faint(ed|ing)?|passed out|black(ed)? out|lost consciousness|collapsed/i,
    /\b(urine|pee)\b.{0,12}\b(dark|brown|cola|red|blood)|\b(?:dark|brown|cola|coke|tea|red|bloody)(?:[\s-]colou?red)? (?:urine|pee)\b|\bblood in (?:my|the) (?:urine|pee)\b/i,
    /rhabdo/i,
    /numb(ness)? on one side|one side.{0,10}(numb|paraly)|slurred speech|can'?t feel my (arm|leg|face)/i,
    /about to (faint|pass out|collapse)|(dizzy|lightheaded).{0,16}(vomit|throw(ing)? up|faint)|(vomit|throw(ing)? up).{0,16}(dizzy|lightheaded)/i,
  ],
  INJURY: /\b(pain|painful|hurts?|hurting|injur\w*|sprain\w*|strain(ed)?|twist(ed)?|pop(ped)?|snap(ped)?|swollen|swelling|bruis\w*|tingl\w*|numb(?!er)\w*|ache|aching|throbbing|dislocat\w*|fractur\w*|torn|tear|ligament|disc|joint)\b/i,
  DOMS: /\bdoms\b|\bsore(ness)?\b|muscle ache|stiff/i,
  JOINT: /\b(joint|knee|lower back|back|shoulder|wrist|ankle|elbow|neck|hip|tingl\w*|sharp|swell\w*|swollen|sprain\w*|numb(?!er)\w*|disc)\b/i,
  TARGET_FEEL: /\b(arms?|biceps?|forearms?|traps?|grip)\b.{0,12}\b(burn(s|ing)?|tire[sd]?|fatigue[sd]?|pump(ed)?|give out|gets? tired|feel it|hurt first)/i,
  LIFT_CTX: /pulldown|pull-?downs?|\brows?\b|pull-?ups?|chin-?ups?|\bcurls?\b|\braises?\b|\bpress\b|deadlift|when i|while i|during/i,
  AROUND: /\b(without|except|avoid(ing)?|skip(ping)?|instead of|other than|that doesn'?t use|not using)\b/i,
  NOT_HURT: [
    /\b(doesn'?t|does not|don'?t|do not|didn'?t|isn'?t|not|no longer|never) (really )?(hurt(s|ing)?|painful|ache|aching|sore)( (any ?more|now|at all))?/gi,
    /\b(no|without)( more| any)? (pain|injur\w*)/gi, /\b(pain|injury|swelling)( is| has| was)?( all| totally| completely)? (gone|went away|disappeared|healed)/gi,
    /\b(avoid(ing)?|prevent(ing|ion)?( of)?|reduce)( an| any| the)?( risk of)? ?(injur\w*|pain|getting hurt)/gi, /\binjury (prevention|risk|free)/gi,
    /\bjoints?\b(?=.{0,12}(health|food|supplement|mobility))|(good|great|best|bad) for (my |your |the )?joints?/gi,
  ],
  HEALED: /\b(doesn'?t|does not|don'?t|do not|isn'?t|no longer) (really )?(hurt(s|ing)?|painful|ache|aching)( (any ?more|now|at all))?|\b(pain|injury|swelling)( is| has| was)?( all| totally| completely)? (gone|went away|disappeared|healed)|\b(is|are|has|have|'s|feels?)( been| all| fully| completely| totally)* (healed|recovered|better now|back to normal|fine now|ok(ay)? now)/gi,
  SICK: /\b(a cold|the flu|flu|fever|covid|cough(ing)?|headache|migraine|stomach ?ache|diarrhea|nausea|nauseous|hung ?over|hangover|dizzy|lightheaded|period cramps|cramps from my period)\b/i,
  ASKS_PLAN: /what (should|can|do) i (do|train|work)|what (exercise|workout)s?|which (exercise|workout)s?|(give|make|suggest|recommend).{0,20}(workout|exercise|routine)|swap|change (it|my)/i,
  SHORT: /\b(only|just)\b.{0,12}\b\d{1,3} ?(min|minutes?|hours?)\b|\bin (under )?\d{1,3} ?(min|minutes?)\b|\b\d{1,3}[- ]?min(ute)? (workout|routine|session)|short on time|quick (workout|session)/i,
  FOOD_ASK: /\bwhat\b.{0,16}\b(eat|drink|foods?|supplements?)\b|\b(foods?|supplements?)\b.{0,16}\b(good|best|help|recommend)|\bcan i (eat|drink|take)\b/i,
  APP_ASK: /\bnotif\w*|\brest\b.{0,14}\b(alert|alarm)|\b(bug|glitch|crash(es|ed|ing))\b|\berror message|\breport (a |an )?(problem|issue)|\b(invite|promo|discount) ?code|\bpremium\b|\b(change|choose|pick|switch)\b.{0,14}\bgoal bod(y|ies)|\bdark mode|\b(apple|samsung) (health|watch)\b|\bhealth connect\b|\bhow (do|can) i (log|add|record)\b.{0,16}\b(photo|barcode|picture)|\b(delete|edit|fix|remove)\b.{0,10}\b(past|old|finished|logged|yesterday'?s)\b.{0,10}\b(workout|session|log|record)/i,
  SHARP: /tingl\w*|numb(?!er)\w*|swell\w*|swollen|sprain\w*|sharp/i,
  KEYS: {
    progress: [/\b(weight|weigh|scale)\b|gain(ed|ing)? weight|put on weight|\b(gaining|losing|dropping)\b.{0,12}\b(too )?(fast|slow(ly)?|quick(ly)?)\b/i, /plateau|not (losing|dropping|gaining|moving)|stuck|same weight|up and down/i,
      /when will|how long (until|till|before)|reach my goal|to my goal|projection|see (my )?abs/i,
      /lose (weight|fat)|fat loss|cut(ting)?\b|progress|body ?fat|on track|how far|inbody|muscle mass|percent/i, /\b(lost|dropped|gained) \d|belly\b/i, /check[- ]?in/i],
    diet: [/\beat|\bate\b|diet|calorie|kcal|protein|carb|\bfat\b|meal|appetite|binge|overeat|\bfoods?\b/i,
      /\brice\b|menu|snack|late-?night|delivery|takeout|eat(ing)? out|dinner party|company dinner|convenience store|cheat|samgyeopsal|pork belly|\bmeat\b|gukbap|water/i,
      /alcohol|drink(ing)?|beer|soju|wine/i, /chicken|ramen|ramyeon|pizza|burger|chips|bread|tteokbokki|soda|coke|coffee|fruit/i,
      /supplement|whey|shake|chicken breast|eggs?\b|sweet potato/i, /breakfast|lunch|dinner/i],
    workout: [/work ?out|routine|program|split|exercise|training|\btrain\b/i, /\binjur\w*|\b(slept|sleep)\b|under the weather|feel(ing)? (sick|off|weak)|pregnan|postpartum|on my period/i, /\bsets?\b|\breps?\b|weight to lift|how heavy|rpe|1rm/i, /\bform\b|posture|technique/i,
      /squat|bench|deadlift|pull-?up|chin-?up|push-?up|lunge|\brow\b|press|curl|\bdips?\b|plank|lat ?pull|pulldown|hip thrust|pilates|yoga|raise|lateral/i,
      /\bgrip\b|thumbless|straps?\b|momentum|traps|lats|delts?|glutes?|hamstrings?/i,
      /cardio|running|\brun\b|walking|steps|cycling|jump rope|stairs|what (should i|to) (do|train) today/i,
      /substitut|alternative|swap|equipment|dumbbell|barbell|machine|band|bodyweight|gym|at home/i,
      /\brest\b|rest day|stretch|warm-?up|body part/i, /\bchest\b|\bback\b|shoulders?|\barms?\b|\blegs?\b|\bbutt\b|\babs\b|\bcore\b|\bcal(?:f|ves)\b|\b(?:bi|tri)ceps?\b|\bquads?\b|\bforearms?\b|\bcrunch(?:es)?\b/i],
    motivation: [/tired|exhausted|lazy|motivat|give up|quit|hate|don'?t want to|don'?t feel like|not in the mood|can'?t be bothered|can'?t do (it|this)|stress|burn(ed|t)? out|no time|bored|boring|depress|annoy|unmotivated|haven'?t (worked out|been to the gym|trained)/i],
    app: [/\bapp\b/i, /button|screen|tab\b|setting/i, /subscri|payment|refund|cancel|notification|log ?in|sign ?in|log ?out|sign ?out|delete (my )?account/i],
  } as Record<'diet' | 'workout' | 'progress' | 'motivation' | 'app', RegExp[]>,
  STRONG: {
    motivation: /motivat|give up|hate|don'?t want to|don'?t feel like|not in the mood|exhausted|lazy|bored|no time|burn(ed|t)? out/i,
    diet: /starv|\bfasting\b|intermittent fast|skip(ping)? meals?|appetite|cheat|binge|overeat|soda|coke|sprite|what (should i|to|can i) (eat|order|buy)/i,
    app: /where (is|do|can)|button|screen|which tab|how (do|can) i (change|edit|cancel)|settings?/i,
  } as Partial<Record<'diet' | 'workout' | 'progress' | 'motivation' | 'app', RegExp>>,
  SMALLTALK: /^(thanks|thank you|thx|hi|hello|hey|ok|okay|got it|cool|nice|great|good (?:morning|afternoon|evening|night)|morning|yes|yep|sure)[\s.!~]*$/i,
  PARTS: [
    [/shoulder/i, 'shoulder'], [/knee/i, 'knee'], [/lower back|\bback\b/i, 'lower back'], [/wrist/i, 'wrist'], [/ankle/i, 'ankle'], [/elbow/i, 'elbow'],
    [/\bhip\b/i, 'hip'], [/\bneck\b/i, 'neck'],
  ] as [RegExp, string][],
  RIGHT: /\bright\b/i,
  LEFT: /\bleft\b/i,
};

// ─── 안전 안내(AI 를 부르지 않는다) ────────────────────────────────────────

export const SAFETY_REPLY_EN: Record<'emergency' | 'injury', { text: string; warning: string }> = {
  emergency: {
    text: 'What you describe may not be a workout problem. It may need to be checked right away. Stop exercising now, sit down and rest. '
      + 'If the symptoms continue or get worse, call 119 or go to the nearest emergency room. If you are alone, tell someone nearby first.',
    warning: 'Chest pain, trouble breathing, fainting and cola-colored urine are not symptoms to push through. Get medical care right away.',
  },
  injury: {
    text: 'Leave the painful area out of today\'s workout. Repeating a painful movement only makes recovery longer. '
      + 'If there is swelling, bruising or tingling numbness, if it hasn\'t improved after two days, or if it hurts at night, see an orthopedic or rehabilitation medicine doctor. '
      + 'You can still train the parts that don\'t hurt. Tell me where it hurts and I\'ll put together today\'s workout without it.',
    warning: 'I can\'t tell what is causing your pain. Never add weight while pushing through pain.',
  },
};

export function injuryReplyEn(part: string | null, q: string): { text: string; warning: string } {
  const base = SAFETY_REPLY_EN.injury;
  if (!part) return base;
  const side = EN.RIGHT.test(q) ? 'right ' : EN.LEFT.test(q) ? 'left ' : '';
  return {
    ...base,
    text: base.text.replace(/You can still train the parts that don't hurt\. .*$/,
      `Skip every exercise that loads your ${side}${part} today and do only exercises that don't use it. If you feel the same pain during any exercise, stop that one too.`),
  };
}

// ─── 응원 · 경고 · 기본 문장 ───────────────────────────────────────────────

export const CHEERS_EN = {
  hard: "It's worth it because it's hard.",
  body: "You've got a body to build.",
  near: "You're not far from your goal.",
  eat: 'Eating is training too.',
} as const;

export const FALLBACK_REPLY_EN = "I'll look at your records a bit more before answering this. Could you ask a little more specifically?";
export const MEAL_ONLY_REPLY_EN = "Here's a meal for you.";

/** 승인 경고 문형(know.warnLine) 영어판 — 대상은 know.warnFor 의 세 가지 */
const WARN_WHAT: Record<string, string> = {
  탄산음료: 'soda',
  야식: 'late-night eating',
  '매일 마시는 술': 'drinking every day',
};
export const warnLineEn = (what: string) => `I know it's hard, but avoid ${WARN_WHAT[what] ?? what} no matter what.`;

/** 다시 쓰게 할 때 덧붙이는 말 */
export const RETRY_LANG_EN = ' 답은 이번에도 영어로 쓴다.';

/** 질문마다 붙이는 언어 블록(prompt.buildTurn) */
/**
 * 파운드로 물으면 킬로 값을 파운드로 바꿔 자료에 넣어 준다 — "앱 기록이 kg 라 파운드로 못 바꾼다" 고 세 번 거절했다(12/31).
 * 셈은 서버가 한다(모델이 지어낸 숫자는 검사에서 걸린다). 정수로 반올림.
 */
export function poundsLine(question: string, ...from: string[]): string | null {
  if (!/\b(?:lbs?|pounds?)\b/i.test(question)) return null;
  const kgs = [...new Set([question, ...from].join('\n').match(/\d+(?:\.\d+)?(?=\s?kg\b)/gi) ?? [])].slice(0, 16);
  return kgs.length ? `회원이 파운드로 물었다 — 바꾼 값: ${kgs.map((k) => `${k}kg = ${Math.round(Number(k) * 2.20462)}lb`).join(' · ')}. 이 값으로 파운드로 답한다(기록은 kg 로 저장된다고만 덧붙일 수 있다)` : null;
}

export const LANG_BLOCK_EN = '<lang>en — 이 답의 모든 글(text · next · warning · cheer · 식단 카드 음식 이름)을 자연스러운 영어로 쓴다. change 칸의 세 이름만은 옮기지 말고 한국어 그대로 둔다. '
  + "호칭은 '회원님' 대신 그냥 you. 숫자 · 단위는 그대로. "
  // 12/9 대표 — 한국 시장은 한국어만. 영어 · 일본어 회원에게는 한국 편의점 제품 · 한국 전용 메뉴를 권하지 않는다
  + '음식은 한국 편의점 제품 · 브랜드나 한국에서만 먹는 메뉴(kimbap · jeyuk · gukbap · 햇반 등)를 쓰지 말고 어디서나 구하는 일반 음식(chicken breast · eggs · Greek yogurt · rice · oats · tofu · fish · fruit 등)으로 든다. '
  + '식단 카드의 t 는 Breakfast · Lunch · Dinner · Snack · Pre-workout · Post-workout 중 하나, u 는 g · ml · pc · slice · scoop · tbsp 중 하나. '
  + '앱 화면 이름은 영어판 이름으로: 오늘=Today, 운동=Workout, 코치=Coach, 식단=Diet, 내 몸=My Body, 설정=Settings(내 몸 탭 오른쪽 위 버튼), 구독 관리 · 해지=Manage or cancel subscription, 내 변화 프로젝트=My change project, 체크인=Check-in, 내 몸 맞추기=Fit my body, 종목과 자세=Exercises & Form, 내 플랜=My plan, 루틴 바꾸기=Change routine, 다른 루틴 둘러보기=Browse other routines, 내 정보=My info, 목표 칼로리 직접 정하기=Set my own calorie target, 편집=Edit, 종목 추가=Add exercise, 유산소=Cardio, 체중 감량 · 유산소=Fat loss · cardio, 인클라인 걷기 30분=Incline walk 30 min, 인클라인 걷기 · 무릎 편하게=Incline walk · easy on the knees, 평지 빠르게 걷기 30분=Brisk flat walk 30 min, 실내 자전거 30분=Stationary bike 30 min, 천국의 계단 30분=Stair climber 30 min, 천국의 계단 인터벌=Stair climber intervals, 러닝머신 인터벌 30분=Treadmill intervals 30 min, 러닝머신 인터벌 · 쉬운 판=Treadmill intervals · easy version, 러닝머신 · 내 속도로=Treadmill at my pace, 체중 기록=Log weight, 운동 기록=Workout log, 개인 기록=Personal records, 다른 앱 기록 가져오기=Import from another app, 지난 운동 적기=Log a past workout, 진행률 · 체크인=Progress · check-in, 의견 · 오류 보내기=Send feedback · report a bug, 의견=Feedback, 목표 몸 4가지 보기=See 4 goal bodies, 다른 날 하기=Pick another day, 운동 조절=Adjust workout, 이대로 하기=Use this, 쓸 수 있는 시간=Time you have, 남은 시간=Time left, 아픈 곳=Sore spots, 컨디션=Condition, 가볍게=Light, 코치 말투=Coach tone, 식단 기록=Food log, 바코드로 담기=Add by barcode, 휴식 알림이 늦게 올 수 있어요=Rest alerts may arrive late, 켜러 가기=Turn on, 화면 사용법 다시 보기=Show screen tips again, 초대 코드가 있나요?=Have an invite code?, 알림=Notifications, 연결=Connected apps, 로그아웃=Sign out, 계정 삭제=Delete account.</lang>';

// ─── 식단 카드(coachMeal) — 영어 단위 · 끼니 이름을 서버 내부(한국어)로 ───────

export const UNIT_EN: Record<string, string> = {
  g: 'g', gram: 'g', grams: 'g', ml: 'ml', pc: '개', pcs: '개', piece: '개', pieces: '개', ea: '개', egg: '개', eggs: '개',
  slice: '장', slices: '장', scoop: '스쿱', scoops: '스쿱', tbsp: '큰술', tablespoon: '큰술', tablespoons: '큰술',
};
export const MEAL_EN: Record<string, string> = {
  breakfast: '아침', lunch: '점심', dinner: '저녁', snack: '간식', 'pre-workout': '운동 전', 'post-workout': '운동 후',
  'pre workout': '운동 전', 'post workout': '운동 후',
};

/** 식품표 영어 이름 — coachMeal FOODS 의 keys 앞쪽 이름과 짝 */
export const FOOD_KEYS_EN: Record<string, string[]> = {
  현미밥: ['brown rice'],
  잡곡밥: ['multigrain rice', 'mixed grain rice'],
  흰쌀밥: ['white rice', 'steamed rice', 'rice'],
  '닭가슴살(생)': ['raw chicken breast'],
  닭가슴살: ['chicken breast'],
  닭다리살: ['chicken thigh'],
  계란흰자: ['egg white'],
  계란: ['boiled egg', 'hard-boiled egg', 'eggs', 'egg'],
  바나나: ['banana'],
  사과: ['apple'],
  고구마: ['sweet potato'],
  감자: ['potato'],
  오트밀: ['oatmeal', 'oats'],
  그릭요거트: ['greek yogurt'],
  우유: ['milk'],
  두유: ['soy milk'],
  두부: ['tofu'],
  연어: ['salmon'],
  참치캔: ['canned tuna', 'tuna'],
  소고기: ['lean beef', 'beef'],
  '돼지 안심': ['pork tenderloin'],
  프로틴: ['protein shake', 'whey', 'protein'],
  땅콩버터: ['peanut butter'],
  아몬드: ['almonds', 'nuts'],
  통밀빵: ['whole wheat bread', 'rye bread'],
  식빵: ['white bread', 'toast'],
  브로콜리: ['broccoli'],
  샐러드: ['salad', 'vegetables', 'lettuce'],
  김치: ['kimchi'],
};

// ─── 검증(validate) — 영어 금지어 · 단위 ────────────────────────────────────

export const BANNED_EN = [
  /\bguarantee\w*/i, /\bdefinitely (lose|gain|work)/i, /100\s?%\s?(guaranteed|effective|success)/i,
  // 굶기를 권하는 꼴
  /\b(try|you should|it'?s fine to|it'?s ok(ay)? to) (fast(ing)?|starv\w*|skip(ping)? (all )?meals)/i, /\bwater fast\b/i, /\bonly eat one meal a day\b/i,
];

/** 부상 고정 안내 뒤 빠른 감량 한 줄(coach/intent.ts FASTER_LOSS_LINE 의 영어) */
export const FASTER_LOSS_LINE_EN = "Also, eating even less to lose weight faster isn't recommended. Losing more than about 1% of your body weight a week makes it easier to lose muscle too. Keep eating your full daily calorie target instead of cutting it further.";
