/* i18n-skip-file (말에서 찾는 낱말뿐이다. 화면에 나가는 글은 data/coachTalk.ts) */
/**
 * 회원이 코치에게 글로 한 짧은 일상 말도 답으로 적는다(12/29) — 다음 날 "어제 피곤하다고 하셨는데" 로 이어진다. AI 를 부르지 않는 낱말 규칙, 순수 함수.
 *  · 아픈 말은 물음에 섞여 있어도 듣는다("무릎이 아픈데 스쿼트 해도 돼요?"). 놓치면 다음 날 부추기게 된다
 *  · 나머지는 헷갈리면 적지 않는다: 긴 말 · 묻는 말 · 남 이야기 · 아니라는 말 · 다른 날 이야기
 *  · 위기 · 섭식 말은 부르는 쪽(services/coachTalkNow.noteTalk)이 먼저 거른다
 */
import type { Ans } from '../data/coachTalk';

const has = (list: readonly RegExp[], s: string): boolean => list.some((r) => r.test(s));

// ─── 남 이야기 ─────────────────────────────────────────────────────────────
/** '엄마가 아프대' 는 남 이야기, '엄마랑 싸웠어' 는 내 이야기 — 뒤에 붙는 말로 가른다 */
const OTHERS: readonly RegExp[] = [
  /(?:엄마|아빠|어머니|아버지|부모님|친구|남편|아내|와이프|여친|남친|여자친구|남자친구|동생|언니|오빠|누나|형|아들|딸|애기|아기|동료|룸메|할머니|할아버지|강아지|고양이|트레이너|회원님|사람들?|다들)(?:이|가|은|는|도|께서|님이|님은|님도)?\s+(?!때문|땜|보느|재우|이?랑|하고)|(?:엄마|아빠|친구|남편|와이프|동생|언니|오빠|누나|형)도/,
  /\b(?:my|our|his|her) (?:mom|mum|dad|mother|father|parents|friend|buddy|wife|husband|gf|bf|girlfriend|boyfriend|brother|sister|son|daughter|kid|roommate|coworker|dog|cat|trainer|partner)(?:'s)?(?: \w+){0,3} (?:is|has|was|got|hurts?|feels?|looks?|can'?t|broke|sprained|tweaked|slept|pulled|said|says|keeps?)\b|\b(?:he|she|they)(?:'s|'re| is| are)\b/i,
  /(?:母|父|妻|夫|嫁|旦那|友達|友人|彼女|彼氏|息子|娘|弟|妹|兄|姉|同僚|先輩|犬|猫|ママ|パパ)(?:さん|ちゃん)?(?:が|は|も)/,
  /(?:我|他|她)?(?:妈妈?|爸爸?|老婆|老公|媳妇|朋友|室友|同事|弟弟|妹妹|哥哥?|姐姐?|儿子|女儿|孩子|对象|男朋友|女朋友|奶奶|爷爷|狗|猫)(?!吵|约|一起|分手|闹)(?:说|他|她|今天|昨晚|最近|也|的|腰|腿|膝|肩|脚|头|手|背|很|好|太|累|生病|受伤|失眠|没睡|扭|摔|住院)/,
];

// ─── 아픔 ──────────────────────────────────────────────────────────────────
const PART = '(?:목|어깨|팔꿈치|팔|손목|손가락|손바닥|손|허리|등|날개뼈|골반|고관절|엉덩이|허벅지|햄스트링|무릎|종아리|정강이|발목|발바닥|발가락|발|아킬레스|승모|갈비뼈|가슴|옆구리|꼬리뼈|배|머리|이빨|치아|관절|인대|근육)';
const PAIN: readonly RegExp[] = [
  /아파(?!트)|아프(?:네|다|고|긴|어|구|지만|기도|ㅠ|당|요|\s*$)|아픔|아픕|아픈(?!\s?(?:날|사람|건지))|통증(?:이|은|도)?\s?(?:있|심|생|계속|느|남|올라|때)|쑤[셔시신]|시큰|욱신|찌릿|저릿|저려|저리[네고다는]|콕콕|쿡쿡|지끈|삐[었끗긋]|삐어|다쳤|다침|다쳐서|접질|접지[르른]|깁스|골절|금\s?갔|뼈가?\s?부러|탈골|파열|염좌|두통|생리통|편두통|얼얼|쓰라|따끔(?!하게)|결[려리림]|땡[겨기긴]|당겨서\s?(?:아|잘\s?못|못)|치통|복통|몸살|회전근개|도[진졌져](?:듯|네|어|나|\s|$)|담\s?(?:이\s?)?(?:왔|와서|와[가요]|걸|결|들)|쥐(?:가)?\s?(?:났|나서|나네|나요|남)|물\s?(?:이\s?)?찼|염증\s?(?:이\s?)?(?:있|생|났|도)|디스크\s?(?:가\s?)?(?:터|도[졌져]|재발|있)/,
  new RegExp(`${PART}[^?？]{0,14}(?:부었|부어|부음|부은|퉁퉁|멍들|멍이|찢어[졌져질]|까졌|까져|나갔|나간\\s?(?:듯|것|거)|안\\s?(?:돌아|올라|펴|굽|구부)|못\\s?(?:돌리|들겠|올리|펴|굽|구부)|말을?\\s?안\\s?들|악\\s?소리|불편[하해함]|늘어[났나]|삐그덕|찝[히혀]|집[히혀]|찌르(?:는|네|듯)|뜨끔|이상[해하]|안\\s?좋아(?!지)|놀랐|놀란|뭉쳐서|나갈\\s?(?:것|거))`),
  /\b(?:my|the) (?:\w+ ){1,3}(?:hurts?|aches?|aching|is (?:so |really |super |kinda |a bit |pretty |still |all )*(?:sore|killing|messed up|swollen|throbbing|stiff|tight|tender|acting up|bothering)|are (?:so |really |super |killing|sore)+|feels? (?:\w+ )?(?:off|weird|tender|sore|sharp|wrong))\b|\bhurts?\b(?! to (?:admit|say))|\b(?:in pain|painful|sharp pain|pain in|throbbing|swollen|headache|migraine|cramps?|cramping|shin splints|pinched|sprained|sprain|strained|injured|acting up|threw out my|threw my back|messed up my|busted my|jammed my|rolled my|twisted my|tweaked (?:my|smth|something)|pulled (?:a|my|smth|something)\b|can'?t (?:turn|lift|bend|move|raise|straighten|grip)(?: my| w| with)?)\b/i,
  /\b(?:knee|back|shoulder|elbow|wrist|ankle|neck|hip|hamstring|calf|foot|heel|quad|groin|achilles|rib|shoulders|knees)s?\b.{0,16}\b(?:sore|tender|killing|pain|ache|achy|aching|swollen|hurting|stiff|clicking|twinge|numb|tingl\w+|wrecked|giving me trouble|acting up)\b|\bsore (?:knee|back|shoulder|elbow|wrist|ankle|neck|throat|hip)\b/i,
  /痛い|痛く(?:て|なっ|なり)|痛む|痛み(?:が|ます|出)|痛めた|痛めて|痛めちゃ|痛っ|激痛|筋を?違え|ズキズキ|ズキッ|ピキッ|ピリピリ|ガンガン|ジンジン|ヒリヒリ|シクシク|しびれ|痺れ|腫れ|捻挫|ひねっ|捻っ|挫い|くじい|ぎっくり|肉離れ|寝違え|つった|つって|攣っ|違和感|骨折|ヒビ|怪我した|ケガした|怪我し[てち]|頭痛|生理痛|腰痛(?!め|予防|対策|体操)|腰やっ|膝やっ|肩やっ|回らん|曲がらない|上がらない/,
  /疼(?!爱)|酸痛|拉伤|扭[了到伤]|闪了|崴|落枕|抽筋|肿[了起]?|受伤了?|伤到|闪[了到]腰|腰闪|发麻|麻了|骨折|骨裂|磨破|破皮|痛(?!快|点|苦)|动不了|抬不起|弯不了|不舒服|不得劲|不太对劲|刺痛|抻[了着到]|岔气|淤青/,
];
/** 아니다 · 나았다 · 만약에 · 빗댄 말 */
const NO_PAIN: readonly RegExp[] = [
  /안\s?아[프파픈픔]|골치|머리\s?아픈\s?(?!데|와중)|아픈\s?(?:사람|분)|아프(?:지|진|지는)\s?(?:않|안|말)|아픈\s?(?:건|거|데|곳|게)는?\s?(?:아니|아닌|없)|통증(?:이|은|도)?\s?(?:없|사라|줄)|아프면|아플|아프게|아프려|다치면|다칠|다치지|다쳤을|나으면|나았|나아졌|나아짐|괜찮아[졌짐]|멀쩡|나중에|혹시|만약|예방|사라졌|없어졌|풀렸|마음[이도은]?\s?아|가슴[이도]?\s?아(?:픈|파)\s?(?:영화|드라마|이야기|얘기)|배\s?아(?:파|프)\s?(?:죽겠|ㅋ)|머리\s?아픈\s?(?:일|문제)|뼈\s?아픈|아픈\s?손가락|(?:예전|작년|저번|지난)[^,.]{0,14}(?:었었|았었|였는데|적)|두통약|왜\s?그런/,
  /\bpeople\b|\b(?:doesn'?t|don'?t|didn'?t|isn'?t|aren'?t|no longer|no|without|not|never|zero) (?:\w+ ){0,3}(?:hurt|hurting|pain|sore|swollen|headache|injur\w+)\b|\bif\b.{0,30}\b(?:hurts?|sore|pain|injur\w+)|\b(?:ever|avoid|prevent|used to|pain[- ]free|all better|healed|went away|gone now|better now|killing it|killed it|no pain no gain|hurts? my (?:feelings|wallet|soul)|headache of a|last (?:year|month|summer))\b/i,
  /痛く(?:ない|なく|ありま)|痛み(?:は|も)?(?:ない|なし|なく|消え|取れ|引い)|痛めない|痛めたら|痛くなったら|痛い時|痛いとき|もし|予防|治った|治りま|耳が痛|頭が痛い(?:話|問題)|痛い(?:話|出費)|心が痛|怪我しない|ケガしない|違和感(?:は|も)?な|前に|昔/,
  /不[疼痛]|不会(?:疼|痛|受伤)|如果|要是|万一|怎么预防|避免|防止|好了|不肿|没(?:有)?(?:受伤|疼|痛|肿)|头疼(?:的(?:问题|事)|哈)|就头疼|心疼|肉疼|心(?:好|很|都|真)?(?:痛|疼)|[疼痛]的人|以前|去年|之前(?:扭|崴|拉|受)/,
];
export function hearPain(s: string): boolean { return has(PAIN, s) && notPain(s) === false; }
/** 낱말은 아픈 말인데 회원 이야기가 아니거나 지금 이야기가 아니다 */
export const notPain = (s: string): boolean => has(NO_PAIN, s) || has(OTHERS, s);

// ─── 나머지 말 ─────────────────────────────────────────────────────────────
const ASKS = /[?？]|알려\s?[줘주]|추천|짜\s?줘|어떻게|뭐야|인가요|할까요?\s*$|[吗嗎呢]\s*$|(?:です|ます)か[。！]?$|教えて|おすすめ|怎么|推荐/;
/** 묻는 말이면 앞에 붙은 사정만 듣는다: "넘 피곤한데 운동 쉴까?" 에서 '넘 피곤한데'. 사정이 없으면 듣지 않는다 */
function head(s: string): string {
  if (!ASKS.test(s)) return s;
  const cut = s.search(/(?:데|서|니까|라)(?=\s)|[,，、.。…!！~\n]|けど|ので|から|\bso\b|\bshould\b|\bcan i\b|\bwhat\b|\bis it\b|，|(?:还|能|要不要|可以)/i);
  if (cut < 2) return '';
  const h = s.slice(0, cut + 1);
  return /면$|때$|\bif\b|\bwhen\b|と$|たら/i.test(h) ? '' : h;
}
/** 아니라는 말 · 다른 날 */
const NOT: readonly RegExp[] = [
  /않[아았은네고으]|아니[고야]|아닌|안\s?(?:피곤|힘들|바[쁘빠]|졸)|피곤하지|덜\s?피곤|별로\s?안|취소|미뤄|미뤘|내일|모레|다음\s?(?:주|달|번)|지난|저번|어제|그제|그저께|주말에|요일|요즘|풀렸|괜찮아졌|(?:하|으|쁘|곤)면\s|때마다|\s때\s|예정이었/,
  /\b(?:not|isn'?t|aren'?t|wasn'?t|never|no longer|yesterday|tomorrow|tmrw|next|last|cancel\w*|less|if|when|used to|was)\b/i,
  /昨日|明日|明後日|来週|先週|週末|じゃない|ではない|くない|(?:疲れ|眠)(?:て|く)ない|なくなった|キャンセル|中止|とき|時は|たら/,
  /昨天|明天|明晚|后天|下周|上周|周[一二三四五六日末]|星期|不(?:累|忙|困|难过)|没那么|取消|如果|要是|的时候|会不会/,
];
const SLEEP_BAD = /잠을?\s?(?:설|못\s?[자잤]|거의|제대로|다\s?잤|한숨|통)|못\s?[잤잠자]|(?:한숨|잠)도?\s?(?:도|를)?\s?못|뒤척|뜬눈|꼬박|자다\s?깨|날\s?(?:샜|새|밤)|잠이\s?(?:통\s?|영\s?|도통\s?)?안\s?[와왔]|(?:한|두|세|네|[1-5])\s?시간\s?(?:밖에|도|만|정도|쯤|남짓)?\s?(?:못\s?)?(?:잤|잠|자고|잔|자서|잤나)|깼|깬\s?듯|깨서|잔\s?거\s?같지|잔거같지|불면|수면\s?(?:점수|시간|부족)|밤\s?(?:새웠|샜|샘|을?\s?새|꼴딱|새서)|악몽/;
const NOT_SLEEP = /푹|꿀잠|잘\s?잤|잘\s?잠|면\s|자면|자도|않|내일|요즘|안\s?깼|안\s?깨|100|\bwell\b|\bgreat\b|\bif\b|よく(?:寝|眠)|ぐっすり|睡得(?:好|香|很好)|睡不着怎么办|如果|会掉|掉肌肉/i;
const SLEEP_X: readonly RegExp[] = [
  /\b(?:slept (?:like (?:crap|shit|garbage|trash)|badly|terribly|poorly|awful\w*|horribl[ey]|maybe|only|like \d)|(?:couldn'?t|didn'?t|barely|hardly) (?:really |even |get any |get much )?(?:sleep|slept|fall asleep)|no sleep|bad sleep|terrible sleep|zero sleep|insomnia|toss(?:ed|ing) (?:and|n|&) turn(?:ed|ing)|up all night|kept waking|woke up (?:like )?(?:\w+ )?(?:times|a million|every)|(?:[1-5]|two|three|four|five|like \d) ?(?:hrs?|hours?) (?:of )?sleep|sleep was (?:trash|awful|terrible|garbage|bad)|awake (?:till|until|since)|(?:kept|had) me (?:up|awake)|up (?:til|till|until) \d)\b/i,
  /眠れな(?:かった|くて)|寝れな(?:かった|くて)|寝(?:られ)?不足|寝付け|寝つけ|目が覚め|(?:しか|ほぼ|全然|あまり|ろくに)(?:寝|眠)(?:て|れ|ら)|徹夜|一睡も|夜泣き|[1-5一二三四]時間(?:しか|睡眠)/,
  /没睡(?!觉的)|睡不着|没法睡|没睡成|吵了?一(?:夜|晚)|失眠|翻来覆去|(?:只|就|才)睡了?|醒了(?:好几|几|[一二三四五六七八两]|\d)|睡得(?:很|太|好)?(?:差|烂|不好|不踏实|浅)|一夜没|通宵|熬(?:了)?(?:一)?(?:个)?(?:通宵|大?夜)|没怎么睡|一晚上没/,
];
const OUT_WHEN = /오늘|\d시|이따|있다가?\s|저녁|퇴근|밤에|좀\s?있다/;
const OUT_WHAT = /회식|송년회|신년회|망년회|모임|약속|외식|환영회|환송회|뷔페|(?:고깃|횟|술|밥|파스타|초밥|국밥|갈비|삼겹살|맛)집|식당|레스토랑|오마카세|예약|(?:고깃|횟|술|밥|파스타|초밥)집|(?:먹으러|마시러|조지러)|밖에서|나가서|사\s?먹|쏘신|쏜대|쏜다|먹고\s?가자|먹자고|한잔|한\s?잔|술자리|생일\s?파티|돌잔치/;
const NOT_OUT = /없|안\s?(?:가|먹|나)|못\s?가|취소|미뤄|미뤘|요일|주말|다음|이번\s?주|내일|모레|어제|그제|지난|저번|했[어는었]|갔[다어는]|먹었|점심(?:에|은)?\s?(?:회식|약속|외식|뷔페|모임|에)|병원|상담|치과|피티|PT|운동\s?약속|집에서/;
const OUT_X: readonly RegExp[] = [
  /\b(?:(?:tonight|this evening|later|after work)\b.{0,40}\b(?:dinner|restaurant|bbq|steakhouse|buffet|sushi|pizza|beers?|drinks|eating out|going out|date|party|hotpot|tacos)|(?:dinner|drinks|restaurant|steakhouse|buffet|sushi|eating out|going out|date night|party|bbq|hotpot|(?:pizza|beers?) (?:\w+ ){0,2}with)\b.{0,40}\b(?:tonight|this evening|later|after work|at \d|for \d))\b|\b(?:company|team|family|birthday|bday) dinner\b|\beating out tonight\b|\bdinner (?:with|w)\b/i,
  /(?:今日|今晩|今夜|夜|このあと|これから|仕事(?:終わ|帰)).{0,24}(?:飲み|外食|会食|居酒屋|焼肉|焼き鳥|焼鳥|寿司|鍋|食べに|食べ放題|レストラン|ディナー|忘年会|新年会|歓迎会|送別会|女子会|宴会|ビュッフェ|予約)|飲み会|会食|忘年会|新年会|(?:今日|今晩|夜)は?外で/,
  /(?:今晚|今天晚上|晚上|下班|今天|待会|等会|等下).{0,20}(?:聚餐|应酬|火锅|烧烤|撸串|烤肉|馆子|餐厅|饭局|出去吃|外面吃|吃饭局|吃席|自助|聚会|年会|喝酒|吃大餐|日料|约了|请客|请吃)|聚餐|应酬|饭局/,
];
const NOT_OUT_X = /\b(?:no|not|lunch|breakfast|brunch|weekend|next|tomorrow|tmrw|yesterday|last|cancel\w*|cook\w*|at home|meal prep|(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b|ない|なくな|昼|ランチ|曜|週末|来週|明日|昨日|中止|キャンセル|没有|不[去吃想]|取消|中午|午饭|周[一二三四五六日末]|星期|下周|明[天晚]|昨[天晚]|在家/i;

/** 운동이 힘들었다는 말은 하루가 힘든 것과 다르다 */
const GYM = /운동|세트|스쿼트|벤치|데드|런지|하체|상체|등\s?날|가슴\s|횟수|무게|식단|참기|종목|플랭크|턱걸이|풀업|푸시업|유산소|런닝|러닝|달리기|버피|자세|배고|\b(?:workout|set|sets|squats?|bench|deadlifts?|leg day|session|diet|cardio|run|reps?)\b|セット|スクワット|ベンチ|筋トレ|トレーニング|脚の日|脚トレ|食事制限|ランニング|深蹲|卧推|硬拉|训练|练腿|这组|动作|跑步|有氧|节食/i;
const TIRED: readonly RegExp[] = [
  /피곤|피로(?!\s?(?:회복|골절))|지쳤|지친다|지쳐|지침|녹초|기운이?\s?(?:하나도\s?|영\s?|너무\s?)?(?:없|안\s?나|빠)|힘이?\s?(?:하나도\s?|영\s?|너무\s?|쭉\s?)?(?:없|안\s?나|빠[졌져짐])|졸려|졸리|졸림|졸음|천근만근|(?:축축|축)\s?[처쳐]|처진다|쳐진다|방전|체력[이도은]?\s?(?:바닥|방전|안|다|거지|고갈)|배터리|진[이도]?\s?다?\s?빠|파김치|뻗었|뻗을|뻗기|쓰러지기\s?직전|몸이?\s?(?:너무\s?|왜이리\s?)?무[거겁]|한\s?몸\s?[됨된이]|나른|노곤|기절\s?(?:직전|각|할)|기진맥진|눈이?\s?(?:자꾸\s?)?감[겨기긴]|에너지[가]?\s?(?:없|0|제로|바닥)|눈꺼풀/,
  /\b(?:tired(?! of)|exhausted|wiped|drained|worn out|no energy|zero energy|low energy|sleepy|beat|knackered|pooped|dead tired|dead on my feet|running on (?:fumes|empty|caffeine|coffee)|burnt out|burned out|sluggish|like lead|can barely (?:move|keep my eyes)|eyes open|fatigued|shattered|gassed|out of gas|need a nap|half asleep|spent)\b/i,
  /疲れ(?:た|て|ました|が|すぎ|切)|くたくた|クタクタ|ヘトヘト|へとへと|だるい|だるく|ダル[いく]|だるすぎ|体が?(?:重|動か)|力(?:が)?(?:出な|入らな)|電池切れ|眠い|眠すぎ|眠くて|ぐったり|バテ|しんど(?=.*体)|体力(?:が)?(?:ゼロ|限界|残って)|元気(?:が)?(?:ない|出ない)/,
  /累|疲惫|疲劳|没力气|没有?力气|(?:一点|点)(?:力气|劲)|掏空|只想躺|眼皮|没劲|没精神|乏|困(?!难|惑|扰)|瘫|电量|没电|打瞌睡|浑身(?:没|无)|提不起(?:劲|精神)|散架|犯困|体力(?:不支|透支)/,
];
const ROUGH: readonly RegExp[] = [
  /힘들(?:어|다|네|었|구|고|당|죠|ㅠ)|힘드[네러]|힘든\s?(?:하루|날)|버거[워운]|벅차|속상|서럽|서러|우울|울고\s?싶|울었|울컥|눈물|스트레스(?!\s?(?:안|없|해소|풀))\s?(?:받|많|쌓|만땅|장난|최고|너무|심|때문|엄청|가\s?(?:심|많|장난|너무)|ㅠ|폭발|이|$)|기분이?\s?(?:너무\s?|영\s?|좀\s?)?(?:안\s?좋|별로|꿀꿀|바닥|최악|꽝|엉망|다운|처[지져])|마음이?\s?(?:좀\s?|너무\s?|많이\s?)?(?:아[파프]|복잡|무거|무겁|힘|심란|안\s?좋)|심란|헤어졌|헤어짐|차였|멘탈|멘붕|되는\s?(?:일|게)이?\s?(?:하나도\s?)?없|일이\s?(?:꼬|안\s?풀)|의욕[이도]?\s?(?:안|없|제로)|짜증|빡[쳐친치]|열받|아무것도\s?(?:하기\s?)?(?:싫|안)|싸웠|싸우고|싸워서|깨졌|깨지고|깨짐|혼났|혼나[고서]|욕\s?먹|떨어[졌짐져].*(?:면접|시험)|(?:면접|시험)[^.]{0,8}(?:떨어|망)|망한\s?(?:하루|날)|최악의?\s?(?:하루|날)|버티느라|빡[세센셌]|외롭|외로[워운]|허무|현타|번아웃|지긋지긋|때려\s?[치쳐]/,
  /\b(?:(?:rough|hard|bad|long|tough|awful|terrible|horrible|crap\w*|shitty|worst|crazy) (?:\w+ )?(?:day|week|one)|worst day|stress\w*|(?:today|day) (?:was|is|has been) (?:\w+ )?(?:awful|terrible|rough|horrible|the worst|hell)|feeling (?:\w+ )?(?:down|low|like crap|like shit|blue|overwhelmed|off|sad|so low)|overwhelmed|been crying|cried|crying|depress\w+|anxious|having a day|just\W+ a lot|going wrong|everything sucks|heartbroken|broke up|dumped|yelled at|chewed out|burst into tears|mental breakdown|not my day|so sad|fed up|feel(?:ing)? like (?:crap|garbage)|can'?t deal|lonely|bummed)\b/i,
  /つらい|辛い(?!もの|物|料理|の)|しんどい|落ち込|へこ[んみ]|凹[んみ]|泣き(?:そう|たい)|泣い|ストレス(?!発散|解消)|うまくいかない|上手くいかない|最悪|別れた|別れて|振られ|怒られ|メンタル|やる気(?:が)?(?:出ない|ゼロ|ない)|イライラ|むしゃくしゃ|気持ちが(?:つい|沈|重)|気分が?(?:沈|落ち|最悪|重)|心が折れ|憂鬱|散々|もう無理|寂しい|モヤモヤ/,
  /心情(?:很|好|太|特别|有点|不|超|超级)?(?:差|不好|低落|糟|down|烂)|难受|难过|压力(?:很|好|太|真的?|特别|超)?(?:大|山大)|撑不住|不顺|烦(?:死|透|躁|得|$)|好烦|心烦|很烦|emo|太难了|想哭|哭了|吵(?:了|完)?(?:一)?架|分手|被(?:老板|领导|骂|批|训|客户)|崩溃|郁闷|委屈|沮丧|糟心|倒霉|心累|破防|丧/i,
];
const BUSY: readonly RegExp[] = [
  /바[빠쁘쁨](?!르)|시간[이은]?\s?(?:별로\s?|너무\s?|진짜\s?|도저히\s?|하나도\s?)?(?:없|안\s?나|부족|모자|안\s?[될돼되])|(?:짬|틈)[이도]?\s?(?:없|안\s?나)|눈코|정신이?\s?없|산더미|빡빡|마감(?!\s?운동)|야근|철야|잔업|회의[가만]?\s?(?:줄|연달|계속|\d|몰|잡|풀)|줄줄이|(?:\d+\s?분|시간)도?\s?(?:못|안)\s?(?:뺄|빼|내|날|나)|못\s?뺄|하루\s?(?:끝|다\s?가)|(?:과제|시험|일|회의|애들?)\s?(?:때문|땜)[^.]{0,14}(?:패스|못)|헬스장\s?(?:갈\s?시간|못\s?(?:갈|가))|일이\s?(?:너무\s?)?(?:많|몰|밀)|밀린\s?일|스케줄[이도]?\s?(?:꽉|빡)|일정[이도]?\s?(?:꽉|빡|많)|꽉\s?(?:찼|참)/,
  /\b(?:busy|swamped|slammed|no time|packed|back to back|back-to-back|deadlines?|short on time|don'?t have (?:the |any |much )?time|crunch time|can'?t (?:squeeze|fit)|hectic|(?:only|maybe) (?:have |got )?\d+ ?min\w*|working late|overtime|buried in|crammed|running around all day|tight schedule|slam packed|no spare)\b/i,
  /忙し(?:い|くて|すぎ|過ぎ)|時間(?:が|も)?(?:ない|なく|無い|無く|取れ|とれ|作れ)|予定(?:が)?(?:ぎっしり|びっしり|パンパン|詰ま)|バタバタ|締め?切り?(?:前|が|に|で)|残業|手が離せ|余裕(?:が)?ない|会議(?:続き|だらけ|が続|ばかり)|分も(?:取れ|とれ)|詰まって/,
  /忙(?!完)|没(?:有)?(?:时间|空)|抽不出|加班|赶(?:ddl|项目|工|稿|报告|方案|进度)|ddl|会(?:一个接一个|开不完|议)|开(?:了)?(?:一天|一整天|不完|好几个).{0,2}会|脱不开身|行程(?:很|太|排)?满|排满|连轴转|顾不上/i,
];

/** 알아들은 것 하나. 없으면 null. joint = 다른 규칙(coachAsk.tuneAsk)이 아픈 부위를 알아들었다 */
export function hearTalk(text: string, joint = false): Ans | null {
  const s = text.trim();
  if (!s) return null;
  if (s.length <= 120 && (joint ? !notPain(s) : hearPain(s))) return 'hurt';
  if (s.length > 60 || has(OTHERS, s)) return null;
  // 잠은 어젯밤 일이라 '어제' 를 거르지 않는다
  if (!NOT_SLEEP.test(s) && head(s) && (SLEEP_BAD.test(head(s)) || has(SLEEP_X, head(s)))) return 'badSleep';
  // 저녁 자리는 물음에 섞여도 뜻이 분명하다("오늘 회식인데 뭐 먹을까?")
  if ((OUT_WHEN.test(s) && OUT_WHAT.test(s) || /^(?:회식|외식)/.test(s) && !ASKS.test(s)) && !NOT_OUT.test(s) || has(OUT_X, s) && !NOT_OUT_X.test(s)) return 'out';
  const h = head(s);
  if (!h || has(NOT, h)) return null;
  if (has(TIRED, h)) return GYM.test(h) && /끝|하고\s?나|했더니|after|後|完/.test(h) ? null : 'tired';
  if (has(BUSY, h)) return 'busy';
  return has(ROUGH, h) && !GYM.test(h) ? 'rough' : null;
}
