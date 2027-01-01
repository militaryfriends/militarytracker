// 자동 복사본 — 직접 고치지 말 것. 원본: src/utils/formPain.ts. 고친 뒤 npm run engine:sync
/* i18n-skip-file */
/**
 * 운동하다 아픈 까닭을 물었을 때(2027-01-01 의견) — "인클라인 스미스 벤치프레스 어깨 아픈 이유" 에 코치가 까닭은 한 마디도 없이
 * "오늘 어깨 종목을 전부 빼라" 고만 답했고, 아래에는 [어깨 피해서] 버튼이 떴다. 회원의 말: "어깨 안 빼도 됨".
 *
 * 종목과 부위를 같이 말했고 다친 신호가 없으면, 그 종목에서 그 부위가 아플 때 먼저 볼 자세 셋과 다음 세트에 할 일을 준다.
 *  · 원인을 단정하지 않는다. 자주 틀리는 자세를 확인하는 순서만 말하고, 그래도 아프면 그 종목 하나만 바꾼다.
 *  · 허리 · 목은 더 조심한다: 그날은 그 종목을 멈춘다.
 *  · 붓기 · 저림 · 뚝 소리 · 며칠째 · 다쳤다 · 병 이름이 있으면 여기서 답하지 않는다(null) → 예전 부상 안내가 답한다.
 *  · "어깨 아픈데 벤치 해도 돼요?" 는 이미 아픈 몸 이야기라 여기서 답하지 않는다.
 * AI 를 부르지 않는다. 글은 여기 한 곳에 네 언어로 적는다. 앱(버튼을 띄울지)과 서버(답)가 같은 파일을 쓴다 — scripts/engine-sync.mjs.
 * 순수 함수. Hermes 에서도 돌게 뒤돌아보기(lookbehind)는 쓰지 않는다.
 */

export type FormLang = 'ko' | 'en' | 'ja' | 'zh';
type L4 = readonly [ko: string, en: string, ja: string, zh: string];
const IX: Record<FormLang, 0 | 1 | 2 | 3> = { ko: 0, en: 1, ja: 2, zh: 3 };

export type FormJoint = 'neck' | 'shoulder' | 'elbow' | 'wrist' | 'back' | 'hip' | 'knee' | 'ankle';
type Fam = 'legcurl' | 'backext' | 'pushup' | 'raise' | 'dip' | 'fly' | 'legext' | 'triceps' | 'legpress' | 'lunge' | 'squat' | 'bridge' | 'hinge' | 'press'
  | 'pull' | 'row' | 'abs' | 'curl' | 'incline' | 'bench';

export interface FormAsk { fam: Fam; joint: FormJoint }

/** 종목 갈래 — 위에서부터 본다('레그 컬' 이 '컬' 로, '업라이트 로우' 가 '로우' 로 가지 않게). 답이 없는 갈래(legcurl · backext)도 잘못 가지 않게 둔다 */
const FAM: readonly (readonly [Fam, RegExp])[] = [
  ['legcurl', /레그\s?컬|\bleg curls?\b|レッグカール|腿弯举/i],
  ['backext', /백\s?익스|하이퍼\s?익스|\b(?:back|hyper)[\s-]?extensions?\b|バックエクステンション|山羊挺身/i],
  ['pushup', /푸[시쉬]\s?업|팔굽혀|\bpush-?\s?ups?\b|腕立て|プッシュアップ|俯卧撑/i],
  ['raise', /레터[럴랄]|사레레|리어\s?델트|(?:사이드|프론트)\s?레이즈|업라이트|벤트\s?오버\s?레이즈|리버스\s?(?:펙|플라이)|\blateral|\b(?:side|front|rear)[\s-](?:delt )?raises?\b|\bupright rows?\b|reverse (?:fly|pec)|(?:サイド|フロント|リア)レイズ|アップライト|(?:侧|前|俯身)平举|直立划船/i],
  ['dip', /딥스|딥\s?머신|벤치\s?딥|\bdips?\b|ディップス|双杠/i],
  ['fly', /플라이|펙\s?덱|크로스\s?오버|\bfl(?:y|ye|yes|ies)\b|pec\s?deck|cross-?overs?\b|(?:ダンベル|ケーブル|チェスト)フライ|ペックデック|クロスオーバー|飞鸟|夹胸/i],
  ['legext', /레그\s?익스|\bleg extensions?\b|レッグエクステンション|腿屈伸/i],
  ['triceps', /푸[시쉬]\s?다운|익스텐션|스컬\s?크러셔|라잉\s?트라이|삼두|킥\s?백|\bskull ?crushers?\b|\bpush-?\s?downs?\b|\btriceps?\b|\boverhead extensions?\b|スカルクラッシャー|プッシュダウン|三頭|エクステンション|三头|绳索下压|颈后臂屈伸/i],
  ['legpress', /레그\s?프레스|\bleg press\w*|レッグプレス|腿举|倒蹬/i],
  ['lunge', /(?:^|[^그이저])런지|스플릿\s?스쿼트|스텝\s?업|\blunges?\b|\bsplit squats?\b|\bstep-?\s?ups?\b|ランジ|スプリットスクワット|弓步|箭步蹲|分腿蹲/i],
  ['squat', /스쿼트|스쾃|\bsquats?\b|\bsquatting\b|スクワット|深蹲/i],
  ['bridge', /힙\s?쓰러|힙\s?쓰러스트|힙쓰|브[릿리]지|\bhip thrusts?\b|\bglute bridges?\b|ヒップスラスト|ヒップリフト|グルートブリッジ|臀推|臀桥/i],
  ['hinge', /데드(?!\s?버그)|루마니안|\brdls?\b|굿모닝|케틀벨\s?스윙|\bdead-?lifts?\b|\bdeadlifting\b|\bgood ?mornings\b|kettlebell swings?|デッドリフト|硬拉/i],
  ['press', /숄더\s?프레스|오버\s?헤드|밀리터리\s?프레스|\bohp\b|아놀드|\b(?:shoulder|overhead|military|arnold) press\w*|ショルダープレス|オーバーヘッド|肩推|推肩(?!膀)/i],
  ['pull', /풀\s?업|턱걸이|친업|랫\s?풀|풀\s?다운|\bpull-?\s?ups?\b|\bchin-?\s?ups?\b|\b(?:lat )?pull-?\s?downs?\b|懸垂|チンニング|ラットプル|引体向上|下拉/i],
  ['row', /로우|\brows?\b|\browing\b|ベントオーバー|シーテッドロ|ローイング|ダンベルロ[ウー]|划船/i],
  ['abs', /크런치|싯업|윗몸|(?:레그|행잉)\s?레이즈|플랭크|복근\s?운동|\bcrunch\w*|\bsit-?\s?ups?\b|\bleg raises?\b|\bplanks?\b|\bab (?:work|exercises?)\b|クランチ|腹筋|プランク|レッグレイズ|卷腹|仰卧起坐|平板支撑|举腿/i],
  ['curl', /컬(?![러링렉])|이두\s?운동|\bcurls?\b|\bcurling\b|\bbiceps? (?:work|exercises?)\b|カール|弯举/i],
  ['incline', /인클라인|\bincline\b(?!\s?walk)|インクライン(?!ウォ)|上斜/i],
  ['bench', /벤치|체스트\s?프레스|플로어\s?프레스|디클라인|가슴\s?(?:운동|프레스)|\bbench(?:ing)?\b|\bchest press\w*|ベンチプレス|チェストプレス|卧推|推胸/i],
];

/** 이름 속의 부위(숄더프레스 · back squat · 어깨 운동)는 아픈 곳이 아니다 */
const NAMES = /숄더\s?프레스|어깨\s?(?:운동|날|데이|루틴)|허리\s?운동|목\s?운동|손목\s?(?:컬|보호대|스트랩)|무릎\s?(?:푸[시쉬]\s?업|보호대|대고)|\bshoulder (?:press\w*|day|workouts?)\b|\bback (?:squats?|day|rows?|workouts?|extensions?)\b|\bhip (?:thrusts?|hinges?)\b|\bknee (?:push|raise|sleeve)\w*|\bwrist (?:wraps?|straps?|curls?)\b|肩の(?:日|トレ)|肩推|推肩(?!膀)|耸肩/gi;
const JOINT: readonly (readonly [FormJoint, RegExp])[] = [
  ['wrist', /손목|\bwrists?\b|手首|手腕/gi], ['ankle', /발목|\bankles?\b|足首|脚踝|脚腕/gi],
  ['shoulder', /어깨|\bshoulders?\b|\bdelts?\b|肩膀|肩/gi], ['elbow', /팔꿈치|\belbows?\b|肘|ひじ|手肘|胳膊肘/gi],
  ['back', /허리|\b(?:lower |low )?back\b|腰/gi], ['hip', /고관절|사타구니|서혜부|골반|\bhips?\b|\bgroin\b|股関節|髋|胯/gi],
  ['knee', /무릎|\bknees?\b|膝盖|膝|ひざ/gi], ['neck', /(?:^|[\s,.!?])목(?=이|은|도|에|뒤|\s|$)|\bneck\b|首|脖子|颈部/gi],
];
const PAIN = /아프|아파|아픈|아픔|아픕|아플(?!까)|통증|불편|시큰|땡[기겨긴김]|땅[기겨긴김]|당[기겨긴김]|결[리려린]|찝[히혀힌]|집[히혀힌]|쑤[시셔신]|욱신|\b(?:hurt(?:s|ing)?|pain(?:ful)?|sore|ach(?:e|es|ing|y)|uncomfortable|discomfort|pinch(?:es|ing)?)\b|痛|違和感|詰ま|疼|不舒服|不适|酸胀/i;
/** 안 아프다 · 안 아프게 하는 법 — 지금 아픈 이야기가 아니다 */
const NOT_PAIN = /안\s?아[프파픈플팠픕]|아프지\s?않|통증[이은]?\s?(?:없|사라)|\b(?:no|without) (?:any )?pain\b|(?:doesn'?t|don'?t|not) hurt|痛くな[いく]|不疼|不痛/i;
/** 다친 신호 · 오래된 통증 · 쉴 때도 아픔 · 병 이름 — 자세로 답할 일이 아니다 */
const SERIOUS = new RegExp([
  '뚝|툭\\s?(?:소리|하고)|우두둑|부었|부어|부은|붓기|멍이|멍\\s?들|저[려린림리]|찌릿|감각|힘이?\\s?(?:안|빠)|탈구|골절|부러[졌진]|파열|찢|인대|디스크|협착|수술|깁스|염좌|건초염|염증|관절염|충돌\\s?증후군|회전근개|오십견|반월판|다쳤|다친|다침|다치|삐끗|삐었|삔|접질',
  '못\\s?(?:움직|들|펴|굽|걷|걸|하겠)|밤에|잘\\s?때|자다가|자고\\s?일어|가만히|평소에도|일상|\\d+\\s?(?:일|주일?|달|개월|년)\\s?(?:째|동안|넘|전부터)|(?:며칠|몇\\s?(?:주|달|개월|년)|한\\s?달|일주일|이주일|오래)\\s?(?:째|동안|넘|전부터|됐|되)|예전부터|만성',
  '\\bnumb|tingl|swoll?en|swell|bruis|\\bpopp(?:ed|ing)|\\bsnapp(?:ed|ing)|\\btorn?\\b|\\btear|dislocat|fractur|herniat|\\bdis[ck]s?\\b|surger|sprain|strain|injur|tend[io]n[io]tis|impingement|rotator|arthrit|sciatica|can\'?t (?:move|lift|raise|bend|walk|straighten)|at (?:night|rest)|all day|for (?:\\d+|a few|several|two|three|a|over a) (?:days?|weeks?|months?|years?)',
  'しびれ|痺|腫れ|あざ|音がし|断裂|脱臼|骨折|ヘルニア|手術|捻挫|炎|けが|怪我|ケガ|痛めた|動かせ|上がらな|夜|安静|普段|\\d+(?:日|週間|か月|ヶ月|年)(?:前|間|以上|ほど|くらい|も)|ずっと',
  '麻(?!烦)|肿|淤青|响声|脱臼|骨折|突出|手术|扭伤|拉伤|撕裂|炎|受伤|动不了|抬不起|晚上|平时也|\\d+(?:天|周|个月|年)(?:了|前|多)|一直疼',
].join('|'), 'i');
/** 이미 아픈 몸으로 해도 되나 · 대신 무엇을 하나 — 예전 길(부상 안내 · 그 부위를 뺀 운동)이 답한다 */
const OTHER_ASK = /해도\s?(?:돼|되|될|괜찮)|하면\s?안|해야\s?(?:돼|되|하|할)|말고|대신|빼고|빼\s?줘|피해서|\bcan i (?:still )?(?:do|bench|squat|train|deadlift|lift|work)|\bshould i (?:still )?(?:do|bench|squat|train|stop|deadlift|skip|rest)|\bis it (?:ok|okay|safe)\b|\binstead\b|\balternatives?\b|\bavoid|ても(?:いい|大丈夫|平気)|代わり|以外|避け|可以(?:做|练|继续)|能(?:做|练|继续)|还能|代替|换成|避开|除了/i;

/** 운동하다 그 부위가 아픈 까닭을 묻는 말인가 — 아니면 null */
export function formAsk(text: string): FormAsk | null {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t || t.length > 200 || !PAIN.test(t) || NOT_PAIN.test(t) || SERIOUS.test(t) || OTHER_ASK.test(t)) return null;
  const fam = FAM.find(([, re]) => re.test(t))?.[0];
  if (!fam) return null;
  let rest = t.replace(NAMES, ' ');
  const hit = new Set<FormJoint>();
  for (const [j, re] of JOINT) rest = rest.replace(re, () => { hit.add(j); return ' ■ '; });
  if (hit.size !== 1) return null;
  const joint = [...hit][0];
  return TABLE[fam]?.[joint] ? { fam, joint } : null;
}

// ─── 확인할 자세 ───────────────────────────────────────────────────────────

const CUES = {
  elbow45: ['팔꿈치를 옆으로 활짝 벌리지 말고 몸통에서 45도쯤으로 모으세요.', "Don't flare your elbows straight out. Keep them about 45 degrees from your torso.", 'ひじを真横に開かず、体から45度くらいに収めましょう。', '手肘不要完全向外张开，与身体保持约45度。'],
  angle30: ['벤치 각도를 30도 안팎으로 낮추세요. 높을수록 어깨로 밀게 됩니다.', 'Lower the bench to about 30 degrees. The steeper it is, the more your shoulders do the pushing.', 'ベンチの角度を30度前後まで下げましょう。角度が高いほど肩で押す形になります。', '把凳子角度降到30度左右。角度越高，肩膀出力越多。'],
  barUpper: ['바가 목이나 쇄골이 아니라 윗가슴으로 내려오게 하세요.', 'Bring the bar down to your upper chest, not your neck or collarbone.', 'バーは首や鎖骨ではなく、胸の上部に下ろしましょう。', '杠铃要落到上胸，而不是脖子或锁骨。'],
  smithUpper: ['스미스머신은 바가 움직이는 길이 정해져 있습니다. 벤치를 앞뒤로 옮겨 바가 목이나 쇄골이 아니라 윗가슴으로 내려오게 맞추세요.', 'On a Smith machine the bar path is fixed. Slide the bench until the bar comes down to your upper chest, not your neck or collarbone.', 'スミスマシンはバーの軌道が決まっています。ベンチを前後に動かし、バーが首や鎖骨ではなく胸の上部に下りる位置に合わせましょう。', '史密斯机的杠铃轨迹是固定的。请前后移动凳子，让杠铃落到上胸，而不是脖子或锁骨。'],
  barMid: ['바가 어깨선이 아니라 가슴 가운데로 내려오게 하세요.', 'Bring the bar down to the middle of your chest, not level with your shoulders.', 'バーは肩のラインではなく、胸の真ん中に下ろしましょう。', '杠铃要落到胸部中间，而不是肩膀的位置。'],
  smithMid: ['스미스머신은 바가 움직이는 길이 정해져 있습니다. 벤치를 앞뒤로 옮겨 바가 어깨선이 아니라 가슴 가운데로 내려오게 맞추세요.', 'On a Smith machine the bar path is fixed. Slide the bench until the bar comes down to the middle of your chest, not level with your shoulders.', 'スミスマシンはバーの軌道が決まっています。ベンチを前後に動かし、バーが肩のラインではなく胸の真ん中に下りる位置に合わせましょう。', '史密斯机的杠铃轨迹是固定的。请前后移动凳子，让杠铃落到胸部中间，而不是肩膀的位置。'],
  dbDepth: ['덤벨을 너무 깊이 내리지 말고, 위팔이 몸통과 나란해지는 데서 멈추세요.', "Don't lower the dumbbells too deep. Stop when your upper arms are level with your torso.", 'ダンベルを深く下ろしすぎず、上腕が胴体と並ぶところで止めましょう。', '哑铃不要放得太低，上臂与躯干齐平时就停。'],
  seat: ['손잡이가 어깨가 아니라 가슴 가운데 높이에 오게 의자를 맞추세요.', 'Set the seat so the handles line up with the middle of your chest, not your shoulders.', 'ハンドルが肩ではなく胸の真ん中の高さに来るように、シートを合わせましょう。', '调整座椅，让把手对准胸部中间，而不是肩膀。'],
  scap: ['어깨뼈를 뒤로 모아 등받이에 붙이고, 미는 동안 어깨가 앞으로 딸려 나오지 않게 하세요.', "Pull your shoulder blades back into the bench and don't let your shoulders roll forward as you press.", '肩甲骨を寄せて背もたれにつけ、押すときに肩が前に出ないようにしましょう。', '把肩胛骨向后夹紧贴住靠背，推的时候不要让肩膀往前跑。'],
  gripWide: ['바를 너무 넓게 잡지 마세요. 바가 가슴에 닿을 때 아래팔이 바닥과 수직이면 됩니다.', "Don't grip the bar too wide. Your forearms should be vertical when the bar touches your chest.", 'バーを広く握りすぎないように。バーが胸についたとき、前腕が床と垂直になる幅が目安です。', '握距不要太宽，杠铃碰到胸时前臂与地面垂直就对了。'],
  slow: ['반동 없이 2~3초에 걸쳐 내릴 수 있는 무게로 낮추세요.', 'Drop to a weight you can lower over 2 to 3 seconds without swinging.', '反動を使わず、2〜3秒かけて下ろせる重さまで落としましょう。', '把重量降到不借力、能用2到3秒慢慢放下的程度。'],
  noSnap: ['팔을 펼 때 팔꿈치를 툭 튕겨 잠그지 말고, 끝에서 살짝 남기세요.', "Don't snap your elbows straight. Stop just short of locking out.", '伸ばすときにひじをカチッとロックせず、少し余裕を残しましょう。', '伸直时手肘不要猛地锁死，留一点余地。'],
  wristStack: ['손목이 뒤로 꺾이지 않게, 바를 손바닥 아래쪽 손목뼈 바로 위에 얹으세요.', "Rest the bar low in your palm, right over your wrist bones, so your wrists don't bend back.", '手首が反らないよう、バーを手のひらの下のほう、手首の骨の真上に乗せましょう。', '把杠放在手掌靠近手腕的位置，手腕不要往后折。'],
  benchFeet: ['발바닥을 바닥에 붙이고 엉덩이가 벤치에서 뜨지 않게 하세요.', 'Keep your feet flat and your hips on the bench.', '足裏を床につけ、お尻がベンチから浮かないようにしましょう。', '双脚踩实地面，臀部不要离开凳子。'],
  benchArch: ['허리를 너무 높게 띄우지 마세요. 손 하나가 들어갈 만큼이면 됩니다.', "Don't over-arch. A gap the size of your hand under your lower back is enough.", '腰を反らしすぎないように。手のひら一枚分のすき間で十分です。', '腰不要拱得太高，能放进一只手就够了。'],
  neckHead: ['머리를 벤치에 편하게 붙이고 목으로 버티지 마세요.', "Rest your head on the bench and don't push with your neck.", '頭をベンチに楽に乗せ、首で踏ん張らないようにしましょう。', '头自然贴在凳子上，不要用脖子使劲。'],
  down: ['어깨가 귀 쪽으로 올라가지 않게 아래로 누른 채 하세요.', 'Keep your shoulders pressed down, away from your ears.', '肩が耳のほうへ上がらないよう、下げたまま行いましょう。', '肩膀往下压，不要往耳朵方向耸。'],
  handsUnder: ['손을 어깨보다 앞에 두지 말고 가슴 옆에 두세요.', 'Place your hands beside your chest, not in front of your shoulders.', '手は肩より前ではなく、胸の横につきましょう。', '双手放在胸部两侧，不要放到肩膀前面。'],
  bodyLine: ['배와 엉덩이에 힘을 줘 몸을 한 줄로 유지하세요.', 'Tighten your abs and glutes and keep your body in one straight line.', 'お腹とお尻に力を入れ、体を一直線に保ちましょう。', '收紧腹部和臀部，让身体保持一条直线。'],
  pushKnee: ['자세가 무너지면 무릎을 대고 하세요.', 'If your form breaks down, do them from your knees.', 'フォームが崩れるなら、膝をついて行いましょう。', '如果姿势保持不住，就跪着做。'],
  pushGrip: ['푸시업 바나 덤벨을 쥐고 손목을 편 채로 하세요.', 'Use push-up handles or hold dumbbells so your wrists stay straight.', 'プッシュアップバーやダンベルを握り、手首を伸ばしたまま行いましょう。', '用俯卧撑架或握住哑铃，让手腕保持伸直。'],
  palm: ['손가락을 펴고 손바닥 전체로 바닥을 미세요.', 'Spread your fingers and push the floor with your whole palm.', '指を開き、手のひら全体で床を押しましょう。', '张开手指，用整个手掌推地。'],
  flyRange: ['팔꿈치가 어깨보다 뒤로 넘어가기 전에 멈추세요.', 'Stop before your elbows go behind your shoulders.', 'ひじが肩より後ろに行く前に止めましょう。', '手肘在越过肩膀后方之前就停下。'],
  flyBend: ['팔꿈치를 살짝 굽힌 채로 그 각도를 끝까지 유지하세요.', 'Keep a slight bend in your elbows and hold that angle all the way.', 'ひじを軽く曲げ、その角度を最後まで保ちましょう。', '手肘保持微弯，全程不要改变角度。'],
  dipDepth: ['위팔이 바닥과 나란해지는 데서 멈추세요. 더 깊이 내려가면 어깨 앞쪽으로 버티게 됩니다.', 'Stop when your upper arms are parallel to the floor. Going deeper puts the load on the front of your shoulders.', '上腕が床と平行になるところで止めましょう。それより深いと肩の前側で支えることになります。', '上臂与地面平行时就停。再往下，肩膀前侧就要承受重量。'],
  front30: ['팔꿈치를 몸 바로 옆이 아니라 30도쯤 앞에 두고 미세요.', 'Press with your elbows about 30 degrees in front of your body, not straight out to the sides.', 'ひじは真横ではなく、30度くらい前に出して押しましょう。', '推的时候手肘不要在正侧面，往前约30度。'],
  noBehind: ['바나 덤벨을 목 뒤로 내리지 말고 얼굴 앞, 귀 높이까지만 내리세요.', "Don't lower the weight behind your neck. Bring it down in front of you, to about ear height.", '首の後ろには下ろさず、顔の前で耳の高さまでにしましょう。', '不要放到颈后，在脸前放到耳朵高度就好。'],
  steady: ['머리 위에서 흔들리지 않는 무게로 낮추세요.', "Drop to a weight that doesn't wobble overhead.", '頭の上でぐらつかない重さまで落としましょう。', '把重量降到举过头顶也不晃的程度。'],
  ribs: ['허리가 뒤로 젖혀지지 않게 배와 엉덩이에 힘을 주세요.', "Tighten your abs and glutes so your lower back doesn't arch.", '腰が反らないよう、お腹とお尻に力を入れましょう。', '收紧腹部和臀部，不要让腰往后仰。'],
  backrest: ['등받이를 세운 벤치에 기대어 앉아서 하세요.', 'Do it seated with your back against an upright bench.', '背もたれを立てたベンチに座って行いましょう。', '坐在靠背竖起的凳子上做。'],
  raiseTop: ['팔을 어깨 높이까지만 드세요.', 'Raise your arms only to shoulder height.', '腕を上げるのは肩の高さまでにしましょう。', '手臂只抬到肩膀高度。'],
  raiseFront: ['몸 바로 옆이 아니라 살짝 앞쪽으로 드세요.', 'Lift slightly in front of your body, not straight out to the sides.', '真横ではなく、少し前に向かって上げましょう。', '不要往正侧面抬，稍微往前一点。'],
  pinky: ['새끼손가락이 위로 가게 손을 비틀지 말고, 손등만 위를 보게 하세요.', "Don't twist your pinkies up. Just keep the backs of your hands facing up.", '小指側を上にひねらず、手の甲が上を向くだけにしましょう。', '不要把小指往上拧，手背朝上就行。'],
  hang: ['팔을 다 편 자리에서 어깨 힘까지 풀지 마세요. 어깨를 살짝 내린 채로 당기기 시작하세요.', "Don't let your shoulders go slack at the bottom. Set them slightly down before you pull.", '腕を伸ばしきったところで肩の力まで抜かず、肩を少し下げた状態から引き始めましょう。', '手臂伸直时不要让肩膀完全放松，先把肩膀微微下沉再开始拉。'],
  pullFront: ['바를 목 뒤가 아니라 윗가슴 쪽으로 당기세요.', 'Pull toward your upper chest, never behind your neck.', '首の後ろではなく、胸の上部に向かって引きましょう。', '拉向上胸，不要拉到颈后。'],
  pullGrip: ['어깨너비보다 조금만 넓게 잡으세요.', 'Grip just a little wider than your shoulders.', '肩幅より少しだけ広く握りましょう。', '握距只比肩膀稍宽一点。'],
  hook: ['손으로 꽉 쥐어 당기지 말고, 손은 걸기만 하고 팔꿈치를 당긴다고 생각하세요.', "Don't squeeze and pull with your hands. Hook the bar and think about pulling with your elbows.", '手で強く握って引かず、手は引っかけるだけにして、ひじを引く意識で行いましょう。', '不要用手使劲拉，手只是钩住，想着用手肘去拉。'],
  neutral: ['손바닥이 마주 보게 잡아 보세요.', 'Try a grip with your palms facing each other.', '手のひらが向かい合う握り方を試しましょう。', '试试手心相对的握法。'],
  rowTuck: ['팔꿈치를 옆으로 벌리지 말고 몸통 가까이로 당기세요.', 'Pull with your elbows close to your torso, not flared out.', 'ひじを開かず、体の近くで引きましょう。', '手肘贴近身体拉，不要向外张开。'],
  rowStop: ['팔꿈치가 몸통을 조금 지나면 멈추세요. 더 당기면 어깨가 앞으로 말립니다.', 'Stop once your elbows are just past your torso. Pulling farther rolls your shoulders forward.', 'ひじが体を少し過ぎたら止めましょう。それ以上引くと肩が前に巻きます。', '手肘刚过身体就停。再拉肩膀就会往前扣。'],
  rowAngle: ['상체를 너무 깊이 숙이지 말고 45도쯤으로 세우세요.', "Don't bend over too far. Raise your torso to about 45 degrees.", '上体を倒しすぎず、45度くらいまで起こしましょう。', '上身不要俯得太低，抬到约45度。'],
  noJerk: ['허리로 튕겨 올리지 말고, 반동 없이 당길 수 있는 무게로 낮추세요.', "Don't jerk the weight up with your back. Use a weight you can pull without swinging.", '腰の反動で引かず、反動なしで引ける重さまで落としましょう。', '不要用腰借力，把重量降到不借力也能拉起的程度。'],
  chestUp: ['가슴을 펴고 등이 둥글게 말리지 않게 하세요.', "Keep your chest up and don't let your back round.", '胸を張り、背中が丸まらないようにしましょう。', '挺胸，不要弓背。'],
  barHands: ['바를 잡는 손을 조금 넓히세요.', 'Widen your grip on the bar a little.', 'バーを握る手幅を少し広げましょう。', '握杠的手稍微放宽一点。'],
  barRest: ['바를 손이 아니라 등 위쪽 근육에 얹으세요. 손은 받치기만 합니다.', 'Rest the bar on your upper back muscles. Your hands only keep it in place.', 'バーは手ではなく背中の上部の筋肉に乗せ、手は添えるだけにしましょう。', '把杠放在上背的肌肉上，手只是扶住。'],
  barNeck: ['바를 목뼈가 아니라 그 아래 등 위쪽 근육에 얹으세요.', 'Rest the bar on the muscles of your upper back, not on your neck.', 'バーは首の骨ではなく、その下の背中上部の筋肉に乗せましょう。', '把杠放在上背的肌肉上，不要压在颈椎上。'],
  wristFlat: ['손목을 안이나 밖으로 꺾지 말고 곧게 두세요.', 'Keep your wrists straight, not curled in or bent back.', '手首を曲げず、まっすぐに保ちましょう。', '手腕保持伸直，不要内扣或外翻。'],
  elbowFix: ['팔꿈치 위치를 고정하고 아래팔만 움직이세요.', 'Keep your elbows in one place and move only your forearms.', 'ひじの位置を固定し、前腕だけを動かしましょう。', '固定手肘，只动前臂。'],
  triRange: ['끝까지 굽혔을 때 당기면, 아프지 않은 데까지만 굽히세요.', 'If it pulls at the bottom, bend only as far as it stays pain-free.', '深く曲げたときに突っ張るなら、痛みが出ないところまでにしましょう。', '弯到底时如果有拉扯感，就只弯到没有痛感的位置。'],
  barClose: ['바를 정강이와 허벅지에 붙인 채로 움직이세요. 몸에서 떨어질수록 허리로 버티게 됩니다.', 'Keep the bar close to your shins and thighs. The farther it drifts, the more your lower back has to hold.', 'バーをすねと太ももに沿わせて動かしましょう。体から離れるほど腰で支えることになります。', '让杠铃贴着小腿和大腿移动。离身体越远，腰承受得越多。'],
  hingeBack: ['허리를 굽히지 말고 엉덩이를 뒤로 빼며 내려가세요. 허리가 말리기 시작하면 거기까지입니다.', 'Push your hips back instead of bending your back. Stop where your lower back starts to round.', '腰を曲げず、お尻を後ろに引いて下ろしましょう。腰が丸まり始めたらそこまでです。', '不要弯腰，而是把臀部往后推。腰开始弓起时就到此为止。'],
  brace: ['움직이기 전에 숨을 들이마시고 배에 힘을 준 채 하세요.', 'Take a breath and tighten your abs before each rep.', '動く前に息を吸い、お腹に力を入れたまま行いましょう。', '每次发力前先吸一口气，收紧腹部。'],
  armsHook: ['팔로 당기지 말고, 편 채로 바를 걸고만 있으세요.', "Don't pull with your arms. Keep them straight like hooks.", '腕で引かず、伸ばしたままバーを引っかけるだけにしましょう。', '不要用手臂拉，手臂伸直，像钩子一样挂住杠铃。'],
  tuck: ['골반이 말려 들어가기 전까지만 앉으세요.', 'Go only as low as you can before your hips tuck under.', '骨盤が丸まる手前までしゃがみましょう。', '只蹲到骨盆开始后卷之前。'],
  kneeTrack: ['무릎이 안쪽으로 모이지 않게, 발끝과 같은 방향으로 굽히세요.', "Don't let your knees cave in. Bend them in line with your toes.", '膝が内側に入らないよう、つま先と同じ方向に曲げましょう。', '膝盖不要内扣，弯曲方向与脚尖一致。'],
  heels: ['뒤꿈치가 들리지 않게 발바닥 전체로 미세요.', 'Keep your heels down and push through your whole foot.', 'かかとが浮かないよう、足裏全体で押しましょう。', '脚跟不要抬起，用整个脚掌发力。'],
  depth: ['통증이 없는 깊이까지만 앉으세요. 깊이는 나중에 늘리면 됩니다.', 'Go only as deep as it stays pain-free. You can add depth later.', '痛みが出ない深さまでにしましょう。深さは後から伸ばせます。', '只蹲到没有痛感的深度，以后再慢慢加深。'],
  longStep: ['앞발을 조금 더 멀리 두어 앞쪽 정강이가 바닥과 수직에 가깝게 하세요.', 'Step out a little farther so your front shin stays close to vertical.', '前足を少し遠くに置き、前のすねが床と垂直に近くなるようにしましょう。', '前脚迈远一点，让前侧小腿接近垂直地面。'],
  platHigh: ['발을 발판 조금 위쪽에 두고 발바닥 전체로 미세요.', 'Place your feet a little higher on the platform and push through your whole foot.', '足をプレートの少し上に置き、足裏全体で押しましょう。', '脚放在踏板稍高的位置，用整个脚掌发力。'],
  platHips: ['엉덩이와 허리가 패드에서 뜨지 않는 데까지만 내리세요.', 'Lower only as far as your hips and lower back stay on the pad.', 'お尻と腰がパッドから浮かないところまで下ろしましょう。', '只放到臀部和腰不离开靠垫的位置。'],
  kneeLock: ['다 폈을 때 무릎을 튕겨 잠그지 마세요.', "Don't snap your knees straight at the top.", '伸ばしきったときに膝をロックしないようにしましょう。', '蹬直时膝盖不要锁死。'],
  extStart: ['무릎을 끝까지 굽힌 데서 시작하지 말고, 조금 편 데서 시작하세요.', 'Start with your knees slightly open, not fully bent.', '膝を深く曲げた位置からではなく、少し伸ばした位置から始めましょう。', '不要从膝盖完全弯曲的位置开始，从稍微伸开的位置开始。'],
  extPad: ['패드는 발목 바로 위에, 무릎은 기계의 회전축과 나란하게 맞추세요.', "Set the pad just above your ankles and line your knees up with the machine's pivot.", 'パッドを足首のすぐ上に、膝をマシンの回転軸に合わせましょう。', '把护垫调到脚踝上方，膝盖对准机器的转轴。'],
  toesOut: ['발을 조금 더 벌리고 발끝을 살짝 바깥으로 돌려 보세요.', 'Widen your stance a little and turn your toes slightly out.', '足幅を少し広げ、つま先を軽く外に向けましょう。', '双脚稍微站宽一点，脚尖略微朝外。'],
  heelPlate: ['뒤꿈치 밑에 얇은 원판을 받쳐 보세요.', 'Try putting thin plates under your heels.', 'かかとの下に薄いプレートを敷いてみましょう。', '试试在脚跟下垫一片薄杠铃片。'],
  bridgeTop: ['위에서 허리를 꺾어 더 올리지 말고, 몸통과 허벅지가 한 줄이면 멈추세요.', "Don't arch your back to go higher. Stop when your torso and thighs form one line.", '上で腰を反らさず、胴体と太ももが一直線になったら止めましょう。', '顶端不要靠塌腰继续抬高，躯干与大腿成一条线就停。'],
  bridgeFeet: ['다 올렸을 때 정강이가 바닥과 수직이 되게 발을 두세요.', 'Place your feet so your shins are vertical at the top.', '上げきったとき、すねが床と垂直になる位置に足を置きましょう。', '脚的位置以顶端时小腿垂直地面为准。'],
  chin: ['턱을 살짝 당기고 시선은 앞쪽에 두세요.', 'Tuck your chin slightly and look forward.', 'あごを軽く引き、視線は前に向けましょう。', '微收下巴，视线看向前方。'],
  floor: ['허리가 바닥에서 뜨지 않는 데까지만 움직이세요.', 'Move only as far as your lower back stays on the floor.', '腰が床から浮かない範囲で動かしましょう。', '只做到腰不离开地面的范围。'],
  bendKnee: ['다리를 쭉 펴지 말고 무릎을 굽혀서 하세요.', 'Bend your knees instead of keeping your legs straight.', '脚を伸ばさず、膝を曲げて行いましょう。', '不要伸直腿，弯曲膝盖来做。'],
  absFirst: ['배에 힘을 먼저 주고 천천히 움직이세요.', 'Tighten your abs first, then move slowly.', '先にお腹に力を入れ、ゆっくり動きましょう。', '先收紧腹部，再慢慢动。'],
  headHands: ['손으로 머리를 잡아당기지 말고, 손은 귀 옆에 대기만 하세요.', "Don't pull on your head. Just rest your fingers beside your ears.", '手で頭を引っ張らず、耳の横に添えるだけにしましょう。', '不要用手拉头，手指轻轻放在耳边。'],
  chinGap: ['턱과 가슴 사이에 주먹 하나 들어갈 틈을 두세요.', 'Keep a fist-sized gap between your chin and chest.', 'あごと胸の間に、こぶし一つ分のすき間を保ちましょう。', '下巴与胸口之间留一个拳头的空隙。'],
  eyes: ['턱을 앞으로 내밀지 말고 시선을 정면에 두세요.', "Don't jut your chin forward. Look straight ahead.", 'あごを前に出さず、視線は正面に向けましょう。', '下巴不要前伸，目视前方。'],
} satisfies Record<string, L4>;
type Cue = keyof typeof CUES;

// ─── 그 종목만 바꿀 때 ─────────────────────────────────────────────────────

/**
 * 앱에 있는 이름 그대로(src/i18n 의 종목 이름) · 집에서도 할 수 있나 · 물어본 종목이 이것인지.
 * 아픈 부위에 힘이 많이 실리는 것(data/joints.ts 의 2)은 권하지 않는다 — 그런 것밖에 없으면 비워 두고 그 종목만 건너뛰게 한다.
 */
const SWAP = {
  inclineMc: { n: ['인클라인 체스트프레스 머신', 'Incline chest press machine', 'インクラインチェストプレスマシン', '上斜推胸机'], re: /인클라인\s?체스트|incline chest|インクラインチェスト|上斜推胸/i },
  chestMc: { n: ['체스트프레스 머신', 'Chest press machine', 'チェストプレスマシン', '坐姿推胸机'], re: /체스트\s?프레스|chest press|チェストプレス|推胸/i },
  floorPress: { n: ['플로어 프레스', 'Floor press', 'フロアプレス', '地板卧推'], home: true, re: /플로어|floor press|フロアプレス|地板/i },
  inclinePush: { n: ['인클라인 푸시업', 'Incline push-up', 'インクラインプッシュアップ', '上斜俯卧撑'], home: true, re: /인클라인\s?푸|incline push|インクラインプ|上斜俯/i },
  rowMc: { n: ['시티드 로우 머신', 'Seated row machine', 'シーテッドロウマシン', '坐姿划船机'], re: /시티드\s?로우|seated row|シーテッドロ|坐姿划船/i },
  chestRow: { n: ['체스트서포티드 로우', 'Chest-supported row', 'チェストサポーテッドロウ', '俯卧支撑划船'], re: /서포티드|supported|サポーテッド|俯卧支撑/i },
  landmine: { n: ['랜드마인 프레스', 'Landmine press', 'ランドマインプレス', '地雷管推举'], re: /랜드마인|landmine|ランドマイン|地雷/i },
  cableRaise: { n: ['케이블 사이드레터럴', 'Cable lateral raise', 'ケーブルサイドレイズ', '绳索侧平举'], re: /케이블|cable|ケーブル|绳索/i },
  sideRaise: { n: ['사이드 레터럴레이즈', 'Side lateral raise', 'サイドレイズ', '哑铃侧平举'], home: true, re: /레터럴|사레레|사이드|lateral|side raise|サイドレイズ|侧平举/i },
  seatedDb: { n: ['시티드 덤벨프레스', 'Seated dumbbell press', 'シーテッドダンベルプレス', '坐姿哑铃推举'], re: /시티드|seated|シーテッド|坐姿/i },
  goblet: { n: ['고블릿 스쿼트', 'Goblet squat', 'ゴブレットスクワット', '高脚杯深蹲'], home: true, re: /고블릿|goblet|ゴブレット|高脚杯/i },
  legPress: { n: ['레그프레스', 'Leg press', 'レッグプレス', '腿举'], re: /레그\s?프레스|leg press|レッグプレス|腿举/i },
  hipThrust: { n: ['힙쓰러스트', 'Hip thrust', 'ヒップスラスト', '臀推'], re: /쓰러|힙쓰|hip thrust|ヒップスラスト|臀推/i },
  gluteBridge: { n: ['글루트 브릿지', 'Glute bridge', 'グルートブリッジ', '臀桥'], home: true, re: /브[릿리]지|glute bridge|グルートブリッジ|臀桥/i },
  hammer: { n: ['해머컬', 'Hammer curl', 'ハンマーカール', '锤式弯举'], home: true, re: /해머|hammer|ハンマー|锤式/i },
  cableCurl: { n: ['케이블컬', 'Cable curl', 'ケーブルカール', '绳索弯举'], re: /케이블|cable|ケーブル|绳索/i },
  rope: { n: ['로프 푸시다운', 'Rope pushdown', 'ローププッシュダウン', '粗绳下压'], re: /로프|rope|ロープ|粗绳/i },
  cableDown: { n: ['케이블 푸시다운', 'Cable pushdown', 'ケーブルプッシュダウン', '绳索下压'], re: /푸[시쉬]\s?다운|push-?\s?down|プッシュダウン|下压/i },
  deadbug: { n: ['데드버그', 'Dead bug', 'デッドバグ', '死虫式'], home: true, re: /데드\s?버그|dead ?bug|デッドバグ|死虫/i },
  legExt: { n: ['레그익스텐션', 'Leg extension', 'レッグエクステンション', '腿屈伸'], re: /레그\s?익스|leg extension|レッグエクス|腿屈伸/i },
} satisfies Record<string, { n: L4; home?: boolean; re: RegExp }>;
type Swap = keyof typeof SWAP;

type Row = readonly [cues: readonly [Cue, Cue, Cue], swaps: readonly Swap[]];
const PUSH_SWAP: readonly Swap[] = ['chestMc', 'floorPress', 'inclinePush'];
const INC_SWAP: readonly Swap[] = ['inclineMc', 'chestMc', 'floorPress'];
const ROW_SWAP: readonly Swap[] = ['chestRow', 'rowMc'];
const PULL_SWAP: readonly Swap[] = ['rowMc', 'chestRow'];
const ARM_SWAP: readonly Swap[] = ['hammer', 'cableCurl'];
const TRI_SWAP: readonly Swap[] = ['rope', 'cableDown'];

const TABLE: Partial<Record<Fam, Partial<Record<FormJoint, Row>>>> = {
  incline: {
    shoulder: [['angle30', 'elbow45', 'barUpper'], INC_SWAP], elbow: [['elbow45', 'noSnap', 'slow'], INC_SWAP], wrist: [['wristStack', 'gripWide', 'slow'], INC_SWAP],
    back: [['benchFeet', 'benchArch', 'angle30'], INC_SWAP], neck: [['neckHead', 'down', 'slow'], INC_SWAP],
  },
  bench: {
    shoulder: [['elbow45', 'scap', 'barMid'], PUSH_SWAP], elbow: [['elbow45', 'noSnap', 'slow'], PUSH_SWAP], wrist: [['wristStack', 'gripWide', 'slow'], ['chestMc', 'floorPress']],
    back: [['benchFeet', 'benchArch', 'brace'], PUSH_SWAP], neck: [['neckHead', 'down', 'slow'], PUSH_SWAP],
  },
  pushup: {
    shoulder: [['handsUnder', 'elbow45', 'down'], ['inclinePush', 'floorPress', 'chestMc']], elbow: [['elbow45', 'noSnap', 'pushKnee'], ['inclinePush', 'floorPress', 'chestMc']],
    wrist: [['pushGrip', 'palm', 'handsUnder'], ['floorPress', 'chestMc']], back: [['bodyLine', 'brace', 'pushKnee'], ['inclinePush', 'floorPress', 'chestMc']],
  },
  fly: { shoulder: [['flyRange', 'flyBend', 'slow'], PUSH_SWAP], elbow: [['flyBend', 'flyRange', 'slow'], PUSH_SWAP] },
  dip: { shoulder: [['dipDepth', 'down', 'slow'], PUSH_SWAP], elbow: [['noSnap', 'dipDepth', 'slow'], PUSH_SWAP] },
  press: {
    shoulder: [['front30', 'noBehind', 'steady'], []], elbow: [['noSnap', 'front30', 'steady'], ['landmine', 'cableRaise', 'sideRaise']],
    wrist: [['wristStack', 'neutral', 'steady'], ['landmine', 'cableRaise', 'sideRaise']], back: [['ribs', 'backrest', 'steady'], ['seatedDb', 'cableRaise', 'sideRaise']],
    neck: [['down', 'eyes', 'steady'], ['cableRaise', 'landmine', 'sideRaise']],
  },
  raise: {
    shoulder: [['raiseTop', 'raiseFront', 'pinky'], []], elbow: [['flyBend', 'raiseTop', 'slow'], ['cableRaise', 'landmine']],
    wrist: [['wristFlat', 'raiseTop', 'slow'], ['cableRaise', 'landmine']], neck: [['down', 'eyes', 'slow'], ['cableRaise', 'landmine']],
  },
  pull: {
    shoulder: [['hang', 'pullFront', 'pullGrip'], PULL_SWAP], elbow: [['hook', 'noSnap', 'pullGrip'], PULL_SWAP], wrist: [['hook', 'neutral', 'pullGrip'], PULL_SWAP],
    neck: [['down', 'eyes', 'slow'], PULL_SWAP],
  },
  row: {
    shoulder: [['rowTuck', 'rowStop', 'noJerk'], ROW_SWAP], elbow: [['hook', 'noSnap', 'noJerk'], ROW_SWAP], wrist: [['hook', 'neutral', 'noJerk'], ROW_SWAP],
    back: [['rowAngle', 'chestUp', 'noJerk'], ROW_SWAP], neck: [['eyes', 'down', 'noJerk'], ROW_SWAP],
  },
  squat: {
    knee: [['kneeTrack', 'heels', 'depth'], ['hipThrust', 'gluteBridge']], back: [['tuck', 'brace', 'chestUp'], ['legExt', 'gluteBridge']],
    hip: [['toesOut', 'tuck', 'kneeTrack'], ['legExt']], ankle: [['heels', 'heelPlate', 'toesOut'], ['legPress', 'hipThrust', 'gluteBridge']],
    shoulder: [['barHands', 'barRest', 'chestUp'], ['goblet', 'legPress']], wrist: [['barRest', 'barHands', 'wristFlat'], ['goblet', 'legPress']],
    elbow: [['barRest', 'barHands', 'wristFlat'], ['goblet', 'legPress']], neck: [['barNeck', 'eyes', 'chestUp'], ['goblet', 'legPress']],
  },
  lunge: {
    knee: [['longStep', 'kneeTrack', 'heels'], ['hipThrust', 'gluteBridge']], hip: [['longStep', 'chestUp', 'depth'], ['legExt']],
    back: [['chestUp', 'brace', 'slow'], ['legExt', 'gluteBridge']], ankle: [['longStep', 'heels', 'depth'], ['legPress', 'gluteBridge']],
  },
  legpress: {
    knee: [['platHigh', 'kneeTrack', 'kneeLock'], ['hipThrust', 'gluteBridge']], back: [['platHips', 'platHigh', 'brace'], ['legExt', 'goblet']],
    hip: [['platHips', 'toesOut', 'kneeTrack'], ['legExt']],
  },
  legext: { knee: [['extStart', 'extPad', 'slow'], ['hipThrust', 'gluteBridge']] },
  hinge: {
    back: [['barClose', 'hingeBack', 'brace'], ['gluteBridge', 'legExt']], knee: [['hingeBack', 'kneeTrack', 'heels'], ['hipThrust', 'gluteBridge']],
    hip: [['hingeBack', 'toesOut', 'slow'], ['legExt']], shoulder: [['armsHook', 'barClose', 'down'], ['hipThrust', 'gluteBridge']],
    elbow: [['armsHook', 'barClose', 'slow'], ['hipThrust', 'gluteBridge']], wrist: [['armsHook', 'wristFlat', 'slow'], ['hipThrust', 'gluteBridge']],
    neck: [['eyes', 'down', 'brace'], ['hipThrust', 'gluteBridge']],
  },
  bridge: {
    back: [['bridgeTop', 'brace', 'bridgeFeet'], ['legExt']], knee: [['bridgeFeet', 'kneeTrack', 'heels'], ['gluteBridge']],
    hip: [['bridgeTop', 'toesOut', 'slow'], ['legExt']], neck: [['chin', 'bridgeTop', 'slow'], ['gluteBridge', 'legExt']],
  },
  curl: {
    elbow: [['slow', 'wristFlat', 'noSnap'], []], wrist: [['wristFlat', 'neutral', 'slow'], ARM_SWAP], shoulder: [['elbowFix', 'down', 'slow'], ARM_SWAP],
    back: [['ribs', 'backrest', 'slow'], ['cableCurl', 'hammer']],
  },
  triceps: {
    elbow: [['triRange', 'elbowFix', 'slow'], []], shoulder: [['elbowFix', 'down', 'slow'], TRI_SWAP], wrist: [['wristFlat', 'neutral', 'slow'], TRI_SWAP],
  },
  abs: {
    back: [['floor', 'bendKnee', 'absFirst'], ['deadbug']], neck: [['headHands', 'chinGap', 'absFirst'], ['deadbug']], hip: [['bendKnee', 'floor', 'absFirst'], ['deadbug']],
  },
};

// ─── 답 ───────────────────────────────────────────────────────────────────

const FAM_NAME: Partial<Record<Fam, L4>> = {
  incline: ['인클라인 프레스', 'the incline press', 'インクラインプレス', '上斜推胸'], bench: ['벤치프레스', 'the bench press', 'ベンチプレス', '卧推'],
  pushup: ['푸시업', 'push-ups', 'プッシュアップ', '俯卧撑'], fly: ['플라이', 'flyes', 'フライ', '飞鸟'], dip: ['딥스', 'dips', 'ディップス', '双杠臂屈伸'],
  press: ['숄더프레스', 'the shoulder press', 'ショルダープレス', '肩推'], raise: ['레터럴레이즈', 'lateral raises', 'サイドレイズ', '侧平举'],
  pull: ['풀업이나 랫풀다운', 'pull-ups or pulldowns', '懸垂やラットプルダウン', '引体向上或下拉'], row: ['로우', 'rows', 'ロウ', '划船'],
  squat: ['스쿼트', 'squats', 'スクワット', '深蹲'], lunge: ['런지', 'lunges', 'ランジ', '弓步蹲'], legpress: ['레그프레스', 'the leg press', 'レッグプレス', '腿举'],
  legext: ['레그익스텐션', 'leg extensions', 'レッグエクステンション', '腿屈伸'], hinge: ['데드리프트', 'deadlifts', 'デッドリフト', '硬拉'],
  bridge: ['힙쓰러스트', 'hip thrusts', 'ヒップスラスト', '臀推'], curl: ['이두 컬', 'curls', 'カール', '弯举'],
  triceps: ['삼두 운동', 'triceps work', '三頭筋の種目', '三头训练'], abs: ['복근 운동', 'ab work', '腹筋の種目', '腹部训练'],
};
const CHEST_MC: L4 = ['체스트프레스', 'the chest press', 'チェストプレス', '坐姿推胸'];
const JOINT_NAME: Record<FormJoint, L4> = {
  shoulder: ['어깨', 'shoulder', '肩', '肩膀'], elbow: ['팔꿈치', 'elbow', 'ひじ', '手肘'], wrist: ['손목', 'wrist', '手首', '手腕'], back: ['허리', 'lower back', '腰', '腰'],
  hip: ['고관절', 'hip', '股関節', '髋部'], knee: ['무릎', 'knee', '膝', '膝盖'], ankle: ['발목', 'ankle', '足首', '脚踝'], neck: ['목', 'neck', '首', '脖子'],
};
const SMITH = /스미스|\bsmith\b|スミス|史密斯/i;
const DUMBBELL = /덤벨|\bdumb-?bells?\b|\bdbs?\b|ダンベル|哑铃/i;
/** 기구에 맞는 말로 — 덤벨인데 바 이야기를 하거나, 머신인데 바 잡는 폭을 말하지 않게 */
function fit(c: Cue, q: string, fam: Fam): Cue {
  const machine = fam === 'bench' && SWAP.chestMc.re.test(q) || SWAP.inclineMc.re.test(q);
  if (c === 'barUpper' || c === 'barMid') return machine ? 'seat' : SMITH.test(q) ? (c === 'barUpper' ? 'smithUpper' : 'smithMid') : DUMBBELL.test(q) ? 'dbDepth' : c;
  if (c === 'gripWide' && (machine || DUMBBELL.test(q))) return 'neutral';
  if (c === 'angle30' && machine) return 'scap';
  return c;
}
/** 받침이 있으면 앞 것, 없으면 뒤 것 */
const tail = (w: string): number => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 : 0; };
const ro = (w: string): string => (tail(w) && tail(w) !== 8 ? '으로' : '로');

/** 시험에서 표를 통째로 본다 — 바꿀 종목이 그 부위에 힘이 덜 실리는지, 이름이 앱과 같은지 */
export const FORM_TABLE = { TABLE, SWAP, CUES, FAM_NAME };

/** home: 집에서 운동하는 회원 — 머신으로 바꾸라고 하지 않는다 */
export function formReply(ask: FormAsk, q: string, lang: FormLang, home = false): { text: string; warning: string } {
  const row = TABLE[ask.fam]![ask.joint]!;
  const i = IX[lang];
  const cues = row[0].map((c, n) => `${n + 1}. ${CUES[fit(c, q, ask.fam)][i]}`).join('\n');
  const swapId = row[1].find((x) => !SWAP[x].re.test(q) && (!home || 'home' in SWAP[x]));
  const sw = swapId ? SWAP[swapId].n[i] : null;
  const fam = (ask.fam === 'bench' && SWAP.chestMc.re.test(q) ? CHEST_MC : FAM_NAME[ask.fam]!)[i];
  const joint = JOINT_NAME[ask.joint][i];
  const care = ask.joint === 'back' || ask.joint === 'neck';
  if (lang === 'en') {
    return {
      text: `If your ${joint} hurts during ${fam}, check these three things first.\n${cues}\n`
        + (care ? `Stop this exercise for today${sw ? ` and do the ${sw.toLowerCase()} instead` : ''}. Next time, start at about half the weight and check again. `
          : `For your next set, drop to about half the weight and stay in the pain-free range. If it still hurts, ${sw ? `swap just this exercise for the ${sw.toLowerCase()} today` : 'skip just this exercise today'}. `)
        + (care ? `Keep other exercises that load your ${joint} light today. ` : "You don't need to drop your other exercises. ")
        + "You can also watch the video in 'Exercises & Form'. If it hurts when you aren't training, or it's the same after two days, see a doctor.",
      warning: "I can't tell you what is causing the pain. This is a way to check the most common form mistakes first. Never add weight and push through it.",
    };
  }
  if (lang === 'ja') {
    return {
      text: `${fam}で${joint}が痛むときは、まずこの3つを確認しましょう。\n${cues}\n`
        + (care ? `今日はこの種目をここでやめ${sw ? `、${sw}に替え` : ''}ましょう。次回は半分くらいの重さから始めて、もう一度確認してください。`
          : `次のセットは半分くらいの重さに落とし、痛みが出ない範囲だけで行いましょう。それでも痛むなら、今日は${sw ? `この種目だけ${sw}に替えてください` : 'この種目だけ休んでください'}。`)
        + (care ? `${joint}に力がかかるほかの種目も、今日は軽めにしましょう。` : 'ほかの種目まで外す必要はありません。')
        + "「種目とフォーム」で動画も確認できます。運動していないときも痛む、2日たっても変わらない場合は受診してください。",
      warning: '痛みの原因は私には判断できません。よくあるフォームの間違いから確認する方法です。痛みを我慢して重量を上げるのは絶対にやめましょう。',
    };
  }
  if (lang === 'zh') {
    return {
      text: `做${fam}时${joint}疼，先检查这三点。\n${cues}\n`
        + (care ? `今天这个动作就到这里${sw ? `，换成${sw}` : ''}。下次从大约一半的重量开始，再检查一遍。`
          : `下一组把重量降到一半左右，只在没有痛感的范围内做。如果还是疼，今天${sw ? `只把这个动作换成${sw}` : '只跳过这个动作'}就行。`)
        + (care ? `其他会用到${joint}的动作，今天也做轻一点。` : '其他动作不用去掉。')
        + '也可以在“动作与姿势”里看视频。如果不运动时也疼，或者过了两天还是一样，请去看医生。',
      warning: '我无法判断疼痛的原因。这只是先从常见的姿势错误开始检查的方法。绝对不要忍着疼加重量。',
    };
  }
  return {
    text: `${fam} 할 때 ${joint}${tail(joint) ? '이' : '가'} 아프면 먼저 이 세 가지를 확인하세요.\n${cues}\n`
      + (care ? `오늘은 이 종목을 여기서 멈추${sw ? `고 ${sw}${ro(sw)} 바꾸` : ''}세요. 다음번에 무게를 절반쯤으로 낮춰 다시 확인하세요. `
        : `다음 세트는 무게를 절반쯤으로 낮추고 아프지 않은 범위에서만 해 보세요. 그래도 아프면 오늘은 이 종목만 ${sw ? `${sw}${ro(sw)} 바꾸세요` : '건너뛰세요'}. `)
      + (care ? `${joint}에 힘이 실리는 다른 종목도 오늘은 가볍게 하세요. ` : '다른 운동까지 뺄 필요는 없습니다. ')
      + "'종목과 자세' 에서 영상도 같이 볼 수 있습니다. 운동하지 않을 때도 아프거나 이틀이 지나도 그대로면 진료를 받아 보세요.",
    warning: '통증의 원인은 제가 판단할 수 없습니다. 자주 틀리는 자세부터 확인하는 방법입니다. 아픈데 참고 무게를 올리는 건 절대 안 됩니다.',
  };
}
