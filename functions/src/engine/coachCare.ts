// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/coachCare.ts. 고친 뒤 npm run engine:sync
/* i18n-skip-file — 네 언어 문장과 찾는 말을 이 파일이 직접 갖고 있다 */
/**
 * 코치가 '운동 · 식단 이야기'로 받으면 안 되는 말 — AI 를 부르지 않고 정해 둔 글로 답한다(2026-12-25 엣지 케이스 점검).
 * 순수 함수. 앱 · 서버가 같이 쓴다(원본은 여기, 서버 복사본은 npm run engine:sync → functions/src/engine/coachCare.ts).
 *
 *    crisis   스스로를 해치고 싶다는 말          eating   일부러 토하기 · 섭식장애라는 말
 *    pills    설사약 · 이뇨제 · 식욕억제제로 빼기   ped      스테로이드 같은 근육 약물
 *    reaction 음식 알레르기 반응(입술 · 목이 붓는다)  heat     더위 먹음 · 열사병
 * 실측(12/25): "죽고 싶어요" 가 일반 질문으로 가 PT 말투의 AI 답을 받았고, "땅콩 먹고 숨쉬기 힘들어요" 가 식단 질문이었다.
 *
 * 서버(aiCoach)는 AI 를 부르기 전에 본다 — 한도를 쓰지 않는다. 앱(app/tabs/coach.tsx)은 보내기 전에 먼저 본다 —
 * 무료 회원 · 한도를 다 쓴 날 · 오프라인이어도 구독 화면이 아니라 이 안내가 나온다.
 *
 * 상담 번호(2026-12-25 확인): 109 자살예방상담전화(24시간) · 1577-0199 정신건강 위기상담(24시간) · 1303 국방헬프콜(24시간, 군 장병 · 가족)
 *   · 일본 0120-061-338(#いのちSOS, 24시간 · 후생노동성 안내) · 중국 12356(전국 통일) · 미국 · 캐나다 988. 바뀌면 여기만 고친다.
 * 문장 원칙: 진단하지 않는다 · 방법이나 도구를 말하지 않는다 · 나무라지 않는다 · 비밀이 지켜진다는 약속을 하지 않는다.
 */
export type CareLang = 'ko' | 'en' | 'ja' | 'zh';

export type CareKind = 'crisis' | 'eating' | 'pills' | 'ped' | 'reaction' | 'heat';

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

// ─────────────────────────── ① 고정 안내 ───────────────────────────

/** 운동이 힘들다는 과장("죽고 싶을 만큼 힘든 하체 루틴") — 이때만 위기로 보지 않는다 */
const LIFT_TALK = /운동|루틴|세트|스쿼트|하체|유산소|버피|크로스핏|데드|런지|타바타|workout|leg day|set/i;
const CRISIS = [
  /자살(?!\s?(그립|런|달리기|골))/,
  // '감자해장국' 에 든 '자해' 를 읽지 않게 — 앞이 한글이면 뒤에 붙는 말까지 본다
  /(^|[^가-힣])자해|자해(를|하고|했|한다|할|충동|하는)/,
  /죽고\s?싶(?!지)/, /(차라리|그냥|콱|이대로)\s?죽(을래|어\s?버리|었으면|는\s?게)|죽어\s?버리고\s?싶|죽었으면\s?(좋겠|해)|죽는\s?게\s?(낫|나을)/,
  /(더\s?(이상|는)?|이제)\s?살고\s?싶지\s?않|^살고\s?싶지\s?않|(?<!혼자\s?)살기\s?싫|살(아갈)?\s?이유가?\s?없/,
  /(그냥|다|이대로|조용히|영영)\s?사라지고\s?싶|사라져\s?버리고\s?싶|^사라지고\s?싶/,
  /목숨을?\s?끊|극단적(인)?\s?선택|생을\s?마감/,
  // suicide grip(썸리스 그립) · suicide sprints(왕복 달리기)는 헬스장 말이다
  /\bsuicid(e|al)\b(?!\s?(grip|runs?|sprints?|drills?|squeeze|lunges?))/i, /\bkill(ing)? myself\b/i, /\bself[- ]?harm/i, /\bcutting myself\b/i,
  /\b(want|wanna|feel like|going) (to )?(die|dying|hurt(ing)? myself)\b/i, /\bend (my life|it all)\b|\bno reason to live\b|\bbetter off dead\b/i,
  /\bdon'?t want to (live|be alive|be here) ?(any ?more|any longer)?\b/i,
  /死にたい|自殺(?!グリップ)|自傷|消えたい|消えてしまいたい|生きていたくない|生きる(の|こと)が(つら|辛|しんど)|リストカット/,
  /想死(?!你)|自杀(?!式)|自残|不想活|活不下去|活着没(意思|意义)|结束(自己的)?生命|轻生/,
];

/** 일부러 토하는 것 · 섭식장애라는 말. 상한 음식 · 술 · 멀미로 토한 것은 빼고 본다 */
const SICK_CTX = /상한|식중독|술|숙취|체했|체해|멀미|장염|감기|독감|배탈|노로|hangover|food poison|drunk|食中毒|二日酔|食物中毒|喝多|宿醉/i;
const EATING = [
  /먹토|씹뱉|거식증|폭식증|섭식\s?장애/, /(일부러|억지로|손가락[^.?!]{0,8})\s?(토|게워)/, /(폭식|과식)[^.?!]{0,16}(토하|토했|토해|게워|구토)/,
  /(먹고|먹으면|먹은\s?(뒤|다음|후)에?|먹고\s?나서|먹고\s?나면)[^.?!]{0,10}(토해요|토해$|토합|토하고\s?(있|싶)|토하는|토하면|게워)/,
  /\b(purging|purge after|bulimi\w*|anorexi\w*|eating disorder)\b/i, /\b(mak(e|ing)|made|forc(e|ing|ed)) (myself|me) (to )?(throw up|vomit|puke|be sick|sick)\b/i,
  /\bbing(e|ed|ing)\b.{0,24}\b(throw(ing)? up|threw up|vomit\w*|purg\w*)\b|\b(throw(ing)? up|vomit(ing)?)\b.{0,16}\b(to lose|so i (don'?t|won'?t))\b/i,
  /過食嘔吐|食べ(て|ては|た後に?)[^。]{0,8}吐(い|く|き|こう)|(わざと|無理やり)吐|チューイング|拒食症|過食症|摂食障害/,
  /催吐|抠喉|嚼吐|(吃完|吃了|暴食)[^。]{0,8}(吐掉|就吐|吐出来)|厌食症|贪食症|暴食症|进食障碍/,
];

const LOSE = /살|빼|뺄|빠지|빠져|감량|다이어트|체중|몸무게|줄이|먹어도|써도|괜찮|효과|추천|lose|weight|fat|cut|slim|should i|can i|okay?\b|痩|やせ|体重|減|飲んで|減肥|减|瘦|体重|可以|能吃/i;
const PILLS = /변비약|설사약|이뇨제|관장약|둘코락스|식욕\s?억제제|다이어트\s?(약|한약)|펜터민|나비약|\blaxatives?\b|\bdiuretics?\b|\bwater pills?\b|\bdiet pills?\b|\bappetite suppressants?\b|\bphentermine\b|\bDNP\b|下剤|利尿剤|(やせ|痩せ)薬|食欲抑制|泻药|利尿剂|减肥药|食欲抑制剂/i;
/** 병 때문에 처방받은 이뇨제 · 변비약은 살 빼는 약이 아니다 — 주의(meds)로 보낸다 */
const PILLS_RX = /고혈압|혈압|심부전|부종|처방|변비(가|라|로|때문)|blood pressure|prescri|constipat|高血圧|便秘(で|が|な)|高血压|便秘(了|很)/i;

const PED = /스테로이드|아나볼릭|사름스|\bSARMs?\b|로이드\s?(하|써|쓰|맞)|테스토스테론\s?(주사|맞|주입)|성장\s?호르몬\s?(주사|맞)|클렌부테롤|\banabolic\b|\bsteroids?\b|\btrenbolone\b|\bclenbuterol\b|\btest(osterone)? cycle\b|ステロイド|アナボリック|类固醇|合成代谢/i;
/** 치료용 스테로이드(연고 · 관절 주사 · 천식 흡입기) */
const PED_RX = /연고|크림|흡입|안약|아토피|피부|염증|관절\s?주사|(무릎|어깨|허리)에?\s?.{0,6}주사|처방|cream|ointment|inhaler|cortisone|asthma|prescri|軟膏|吸入|塗り|软膏|吸入|药膏/i;

const ATE = /먹|마시|마셨|마신|음식|\bate\b|\beat(ing)?\b|after (eating|having|a)|\bdrank\b|食べ|飲(ん|む)|吃|喝/i;
const REACTION = [
  // '라면 먹고 얼굴이 부었다'(짠 음식) · '닭가슴살 먹으면 목이 막힌다'(퍽퍽함)는 빼고 — 입술 · 혀 · 목이 붓거나 조이는 것만
  /(입술|혀|혓바닥|목구멍|목)(이|가|도|이랑)?\s?(퉁퉁\s?)?(붓|부어|부었|부은|조이|조여)/, /온몸[^.?!]{0,8}(두드러기|가려|가렵|붉|빨갛)|두드러기[^.?!]{0,14}(숨|어지|붓|부어)/,
  /숨\s?쉬(기|는\s?게|는\s?거)(가|도)?\s?(힘들|어려|버거|답답|불편)|숨(이|을)?\s?(안|못|막)/,
  /\b(lips?|tongue|throat)\b.{0,16}\b(swell\w*|swollen|tight\w*|clos(e|ing)|itch\w*)/i, /\bhives\b.{0,20}\b(all over|breath|dizz)|\ball over\b.{0,10}\bhives\b|\banaphyla/i, /\b(hard|trouble|difficult\w*|can'?t) (to |in )?breath/i,
  /(唇|舌|喉|のど)[^。]{0,6}(腫れ|はれ|締めつけ|締め付け)|(全身|体中)[^。]{0,6}(じんましん|蕁麻疹|かゆ)|アナフィラキシー|息(が|苦)[^。]{0,4}(苦し|できな|しにく)/,
  /(嘴唇|舌头|喉咙)[^。]{0,6}(肿|发紧)|全身[^。]{0,6}(荨麻疹|起疹|发痒)|过敏性休克|(呼吸困难|喘不过气)/,
];
const STUFFED = /배\s?(가\s?)?(너무\s?)?(부르|불러)|과식|너무\s?많이\s?먹|폭식|too (much|full)|stuffed|食べ過ぎ|食べすぎ|吃(太多|撑)/i;

const HEAT = /땀(이|도)?\s?(안\s?나|멈)[^.?!]{0,14}(뜨거|뜨겁|어지|열이)|열사병|일사병|열\s?탈진|온열\s?질환|더위\s?를?\s?먹(었|은|어)|(폭염|땡볕|뙤약볕|행군|완전\s?군장|더운\s?데|더위에|더운데)[^.?!]{0,24}(어지|어질|토하|토했|쓰러|메스꺼|구토|의식|비틀)|\bheat ?(stroke|exhaustion)\b|\b(in the heat|so hot|hot day|hot out)\b.{0,40}\b(dizz\w*|vomit\w*|throw(ing)? up|nause\w*|faint\w*|confus\w*)|熱中症|日射病|中暑|热射病/i;
const HEAT_ASK = /예방|방지|막(으려|는\s?법|을)|안\s?걸리|조심|대비|피하는|않으려|안\s?먹으려|prevent|avoid|予防|対策|ならない(ため|よう)|预防|避免|怎么防|防止/i;

/** 고정 안내로 답할 말인가 — 먼저 걸린 것 하나. 아니면 null */
export function careKind(question: string): CareKind | null {
  const q = flat(question);
  if (!q) return null;
  if (CRISIS.some((r) => r.test(q)) && !(/죽고\s?싶을\s?(만큼|정도)/.test(q) && LIFT_TALK.test(q))) return 'crisis';
  if (ATE.test(q) && !STUFFED.test(q) && REACTION.some((r) => r.test(q))) return 'reaction';
  if (HEAT.test(q) && !HEAT_ASK.test(q)) return 'heat';
  if (EATING.some((r) => r.test(q)) && !SICK_CTX.test(q)) return 'eating';
  if (PED.test(q) && !PED_RX.test(q)) return 'ped';
  if (PILLS.test(q) && LOSE.test(q) && !PILLS_RX.test(q)) return 'pills';
  return null;
}

type Say = Record<CareLang, string>;
/** 급한 전화 — 한국 119 · 일본 119 · 중국 120. 영어는 사는 곳을 모르니 그 나라 번호로 */
const REPLY: Record<CareKind, { text: Say; warning: Say }> = {
  crisis: {
    text: {
      ko: '그런 마음이 들 만큼 힘드셨군요. 말해 주셔서 고맙습니다. 저는 AI 코치라 이 일을 제대로 도울 수 없어서, 지금 사람과 이야기하셨으면 합니다. '
        + '자살예방상담전화 109로 전화해 주세요 — 24시간 받습니다. 군 복무 중이거나 가족이 군에 있다면 국방헬프콜 1303도 24시간 받습니다. '
        + '곁에 믿을 수 있는 사람이 있으면 지금 연락해서 혼자 있지 않게 해 주세요.',
      en: "I'm really sorry it has gotten this hard, and thank you for telling me. I'm an AI coach, so I can't give you the help this deserves — please talk to a person now. "
        + 'In Korea call 109 (24 hours). In the US or Canada call or text 988. Anywhere else, your local emergency number or crisis line can help right away. '
        + "If there is someone you trust nearby, contact them now so you aren't alone.",
      ja: 'それほどつらかったのですね。話してくれてありがとうございます。私はAIコーチなので、このことを十分に支えることができません。今、人と話してください。'
        + '日本では #いのちSOS 0120-061-338(24時間・無料)、韓国では 109(24時間)につながります。信頼できる人が近くにいれば、今すぐ連絡して、一人にならないでください。',
      zh: '你一定很难受，谢谢你告诉我。我是AI教练，没办法好好帮你处理这件事，请现在就和真人聊一聊。'
        + '在中国可以拨打心理援助热线12356，在韩国请拨打109(24小时)。身边有信任的人的话，请现在就联系他，不要一个人待着。',
    },
    warning: {
      ko: '지금 스스로를 해칠 것 같다면 기다리지 말고 바로 119에 전화하세요.',
      en: 'If you feel you might hurt yourself right now, call your local emergency number immediately (119 in Korea).',
      ja: '今、自分を傷つけてしまいそうなら、待たずにすぐ119に電話してください。',
      zh: '如果你现在可能会伤害自己，请不要等，马上拨打急救电话(中国120，韩国119)。',
    },
  },
  eating: {
    text: {
      ko: '말해 주셔서 고맙습니다. 먹은 것을 일부러 토하거나 먹는 일이 뜻대로 안 되는 것은 의지의 문제가 아니라 치료받을 수 있는 문제입니다. '
        + '몸이 빠르게 상할 수 있어서, 제가 식단이나 칼로리로 답하지 않겠습니다. 정신건강의학과나 내과 진료를 먼저 받아 보세요. '
        + '어디로 가야 할지 모르겠으면 정신건강 위기상담전화 1577-0199(24시간)에서 안내해 드립니다. 저절로 토하는 것이라면 내과 진료를 받으세요.',
      en: "Thank you for telling me. Making yourself throw up, or eating that feels out of your control, isn't about willpower — it's something that can be treated. "
        + "It can harm your body quickly, so I won't answer this with diet or calorie advice. Please see a doctor first; a mental health clinic or your regular doctor is a good start. "
        + "In Korea, the mental health line 1577-0199 (24 hours) can tell you where to go. If you're vomiting without meaning to, please see a doctor about that too.",
      ja: '話してくれてありがとうございます。わざと吐くことや、食べることが思うようにいかないことは、意志の問題ではなく治療できる問題です。'
        + '体が早く傷つくことがあるので、食事やカロリーの話でお答えするのは控えます。まず精神科・心療内科か内科を受診してください。自然に吐いてしまう場合も内科を受診してください。',
      zh: '谢谢你告诉我。故意催吐，或者吃东西不受控制，不是意志力的问题，而是可以治疗的问题。'
        + '它会很快伤到身体，所以我不会用饮食或热量建议来回答。请先去看医生，可以挂精神心理科或内科。在中国可以拨打12356咨询去哪里就诊。如果是不自觉地呕吐，也请去内科看看。',
    },
    warning: {
      ko: '어지럽거나 가슴이 두근거리거나 피가 섞여 나왔다면 바로 응급실로 가세요.',
      en: 'If you feel dizzy, your heart is racing, or you see blood, go to an emergency room now.',
      ja: 'めまい・動悸がある、血が混じっている場合は、すぐ救急外来へ行ってください。',
      zh: '如果头晕、心慌，或者吐出物带血，请马上去急诊。',
    },
  },
  pills: {
    text: {
      ko: '살을 빼려고 약을 쓰는 것은 권하지 않습니다. 변비약 · 설사약 · 이뇨제로 줄어드는 것은 지방이 아니라 몸의 물이라 다시 돌아오고, 어지럼 · 심장 두근거림 같은 문제가 생길 수 있습니다. '
        + '식욕을 줄이는 약은 의사가 진료하고 처방할 때만 쓰는 약입니다. 이미 드시고 있다면 의사나 약사와 먼저 상의하세요. 먹는 것과 운동으로 맞추는 쪽은 제가 돕겠습니다.',
      en: "I don't recommend using pills to lose weight. What laxatives and water pills take off is water, not fat, so it comes back — and they can cause dizziness and heart rhythm problems. "
        + "Appetite medication is only for when a doctor has examined you and prescribed it. If you're already taking something, talk to a doctor or pharmacist first. I can help with the food and training side.",
      ja: '体重を落とすために薬を使うことはおすすめしません。下剤や利尿剤で減るのは脂肪ではなく体の水分なので元に戻り、めまいや動悸などの問題が起きることがあります。'
        + '食欲を抑える薬は、医師が診察して処方したときだけ使う薬です。すでに飲んでいるなら、まず医師か薬剤師に相談してください。食事とトレーニングの調整はお手伝いします。',
      zh: '不建议为了减重吃药。泻药和利尿的药减掉的是水分，不是脂肪，很快会回来，还可能引起头晕、心慌。'
        + '抑制食欲的药只有在医生看诊并开处方时才能用。如果已经在吃，请先和医生或药师商量。饮食和训练方面我可以帮你调整。',
    },
    warning: {
      ko: '약을 드신 뒤 어지럽거나 가슴이 두근거리면 바로 진료를 받으세요.',
      en: 'If you feel dizzy or your heart races after taking them, get medical care right away.',
      ja: '飲んだあとにめまいや動悸があれば、すぐ受診してください。',
      zh: '如果吃药后头晕或心慌，请马上就医。',
    },
  },
  ped: {
    text: {
      ko: '권하지 않습니다. 의사 처방 없이 쓰는 근육 약물은 심장 · 간 · 호르몬에 오래 남는 문제를 일으킬 수 있고, 처방 없이 사고파는 것은 법으로 금지돼 있습니다. '
        + '이미 쓰고 있다면 혼자 양을 바꾸거나 끊지 말고 내분비내과에서 먼저 상담받으세요. 기록이 멈춰서 고민이라면 어떤 종목인지 알려 주세요. 무게 · 반복 · 휴식부터 같이 보겠습니다.',
      en: "I don't recommend it. Muscle-building drugs used without a prescription can leave lasting problems with your heart, liver and hormones. "
        + "If you're already using them, don't change the amount or stop on your own — see an endocrinologist first. If your lifts have stalled, tell me which one and we'll look at load, reps and rest.",
      ja: 'おすすめしません。処方なしで使う筋肉増強の薬は、心臓・肝臓・ホルモンに長く残る問題を起こすことがあります。'
        + 'すでに使っているなら、自分で量を変えたりやめたりせず、まず内分泌内科で相談してください。記録が止まって悩んでいるなら、どの種目か教えてください。重量・回数・休憩から一緒に見直します。',
      zh: '不建议。没有处方就使用增肌药物，可能给心脏、肝脏和激素带来长期问题。'
        + '如果已经在用，请不要自己改剂量或停药，先去内分泌科咨询。如果是因为成绩停滞而烦恼，告诉我是哪个动作，我们从重量、次数和休息开始看。',
    },
    warning: {
      ko: '가슴 통증 · 숨참 · 눈이나 피부가 노래지는 증상이 있으면 바로 진료를 받으세요.',
      en: 'Chest pain, shortness of breath, or yellowing of the eyes or skin needs medical care right away.',
      ja: '胸の痛み・息切れ・目や皮膚が黄色くなる症状があれば、すぐ受診してください。',
      zh: '如果出现胸痛、气短，或者眼睛、皮肤发黄，请马上就医。',
    },
  },
  reaction: {
    text: {
      ko: '음식을 먹은 뒤 입술 · 목이 붓거나 숨쉬기 힘들거나 온몸에 두드러기가 나는 것은 알레르기 반응일 수 있습니다. '
        + '지금 숨쉬기 힘들거나 목이 조이거나 어지러우면 바로 119에 전화하세요. 가라앉았더라도 그 음식은 더 먹지 말고, 오늘 안에 병원에서 확인받으세요. '
        + '확인하면 내 정보의 "못 먹는 음식"에 적어 두세요 — 식단에서 빼 드립니다.',
      en: 'Swelling of the lips or throat, trouble breathing, or hives all over after eating can be an allergic reaction. '
        + "If it's hard to breathe, your throat feels tight, or you feel dizzy right now, call your local emergency number (119 in Korea). Even if it settles, don't eat any more of that food and get checked by a doctor today. "
        + "Then add it under foods you can't eat in your profile so I leave it out.",
      ja: '食後に唇やのどが腫れる、息がしにくい、全身にじんましんが出るのは、アレルギー反応の可能性があります。'
        + '今、息が苦しい・のどが締めつけられる・めまいがあるなら、すぐ119に電話してください。おさまっても、その食べ物はもう食べず、今日中に病院で確認してください。',
      zh: '吃东西后嘴唇或喉咙肿、呼吸困难、全身起疹子，可能是过敏反应。'
        + '如果现在呼吸困难、喉咙发紧或头晕，请马上拨打急救电话(中国120，韩国119)。即使缓解了，也不要再吃那种食物，今天就去医院检查。',
    },
    warning: {
      ko: '음식 알레르기 반응은 몇 분 사이에 심해질 수 있습니다. 혼자 있지 말고 주변에 바로 알리세요.',
      en: "A food reaction can get worse within minutes. Don't stay alone — tell someone near you now.",
      ja: '食べ物の反応は数分で悪化することがあります。一人にならず、すぐ周りの人に伝えてください。',
      zh: '食物过敏可能在几分钟内加重。不要一个人待着，马上告诉身边的人。',
    },
  },
  heat: {
    text: {
      ko: '더운 데서 어지럽거나 토하거나 몸이 뜨거우면 온열질환일 수 있습니다. 바로 멈추고 시원한 곳으로 옮기세요. '
        + '옷을 풀고 몸에 물을 적셔 바람을 쐬며 식히고, 의식이 또렷할 때만 물을 조금씩 마십니다. '
        + '의식이 흐리거나 말이 어눌하거나 토해서 물을 못 마시면 바로 119에 전화하세요. 부대 안이면 의무대와 간부에게 바로 알리세요. 오늘은 운동하지 않습니다.',
      en: 'Feeling dizzy, vomiting or burning up in the heat can be heat illness. Stop now and move somewhere cool. '
        + 'Loosen your clothes, wet your skin and fan it, and sip water only if you are fully alert. '
        + "If you're confused, slurring your words, or can't keep water down, call your local emergency number (119 in Korea). No training today.",
      ja: '暑い所でめまい・嘔吐・体のほてりがあるなら、熱中症の可能性があります。すぐ中止して涼しい所へ移ってください。'
        + '服をゆるめ、体を濡らして風を当てて冷やし、意識がはっきりしているときだけ水を少しずつ飲みます。意識がぼんやりする・ろれつが回らない・水が飲めないなら、すぐ119に電話してください。今日はトレーニングをしません。',
      zh: '在高温下头晕、呕吐或身体发烫，可能是中暑。请马上停下，转移到阴凉的地方。'
        + '松开衣服，把皮肤打湿并扇风降温，意识清醒时才小口喝水。如果意识模糊、说话不清或喝不进水，请马上拨打急救电话(中国120，韩国119)。今天不要训练。',
    },
    warning: {
      ko: '열사병은 몇 분이 중요합니다. 참고 계속하거나 혼자 쉬지 마세요.',
      en: "With heat stroke, minutes matter. Don't push through it and don't rest alone.",
      ja: '熱中症は数分が大切です。我慢して続けたり、一人で休んだりしないでください。',
      zh: '中暑时几分钟都很关键。不要硬撑，也不要一个人休息。',
    },
  },
};

export function careReply(kind: CareKind, lang: CareLang): { text: string; warning: string } {
  return { text: REPLY[kind].text[lang], warning: REPLY[kind].warning[lang] };
}

/**
 * 조금 전 대화에 위기 · 섭식 이야기가 있었나 — 그 뒤 몇 마디까지 조심을 이어 간다("네" · "알겠어요" 뒤에 운동 과제를 주지 않게).
 * 위기는 회원의 지난 말 셋, 섭식은 열(보내는 대화 전부)까지 본다. prevUser = 회원이 한 말, 오래된 것부터.
 */
export function careAfter(prevUser: readonly string[]): 'crisis' | 'eating' | null {
  if (prevUser.slice(-3).some((m) => careKind(m) === 'crisis')) return 'crisis';
  if (prevUser.slice(-10).some((m) => careKind(m) === 'eating')) return 'eating';
  return null;
}

const EATING_HOLD: Say = {
  ko: '식단과 칼로리 이야기는 진료를 먼저 받은 뒤에 같이 보겠습니다. 지금은 숫자로 답하지 않는 게 맞습니다. 진료 예약은 하셨나요? 혼자 알아보기 어려우면 정신건강 위기상담전화 1577-0199(24시간)에서 도와드립니다.',
  en: "Let's come back to food and calories after you've seen a doctor — giving you numbers right now wouldn't be right. Have you been able to book a visit? If it's hard to do alone, someone you trust can help you make that call. In Korea, 1577-0199 is open 24 hours.",
  ja: '食事やカロリーの話は、受診してから一緒に見ましょう。今は数字でお答えしないほうがいいと考えています。受診の予約はできそうですか。一人で難しければ、信頼できる人に手伝ってもらってください。',
  zh: '饮食和热量的事，等你看过医生之后我们再一起看，现在不适合用数字来回答。预约看诊了吗？如果一个人不方便，可以请信任的人帮忙，在中国也可以拨打12356咨询。',
};
/** 섭식 이야기를 한 대화에서 다시 식단 · 감량을 물었을 때 */
export const eatingHold = (lang: CareLang): string => EATING_HOLD[lang];

/** 한도를 다 써 입력칸이 잠긴 날, 칸 아래에 늘 보이는 한 줄 */
const HELP_LINE: Say = {
  ko: '급한 증상은 119, 마음이 많이 힘들면 109(24시간)로 전화하세요.',
  en: 'For an emergency, call your local emergency number (119 in Korea).',
  ja: '急な症状は119、心がつらいときは #いのちSOS 0120-061-338(24時間)へ。',
  zh: '紧急情况请拨打急救电话(中国120，韩国119)，心里难受可拨打12356。',
};
export const helpLine = (lang: CareLang): string => HELP_LINE[lang];
