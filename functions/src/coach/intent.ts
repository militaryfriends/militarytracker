/**
 * 질문 의도 분류 — 규칙(키워드)만. AI 로 분류하면 호출이 두 번이 되므로 쓰지 않는다.
 * 애매하면 'general'. 위험 신호(응급 · 부상)는 다른 의도보다 먼저 본다.
 * 빗나간 분류는 coachLog 로 보고 규칙을 더한다.
 */

import { formAsk } from '../engine/formPain';
import { EN, FASTER_LOSS_LINE_EN, SAFETY_REPLY_EN, injuryReplyEn, type Lang, type LangKeys } from './en';
import { FASTER_LOSS_LINE_JA, JA, SAFETY_REPLY_JA, injuryReplyJa } from './ja';
import { FASTER_LOSS_LINE_ZH, SAFETY_REPLY_ZH, ZH, injuryReplyZh } from './zh';
import { LINE_WORDS } from './lineTalk';
import { CARDIO_Q, cardioAsk } from './cardio';

/** 한국어 밖의 키워드 묶음 — 영어(12/5) · 일본어(12/9) · 중국어(12/23). 어느 언어로 물어도 같은 순서로 본다 */
const FOREIGN: readonly LangKeys[] = [EN, JA, ZH];
const KANA = /[ぁ-んァ-ヶ]/;
const HAN = /[一-鿿]/;
/**
 * 한자는 일본어 · 중국어가 겹친다 — 가나 없이 한자가 있으면 중국어 묶음, 그 밖은 지금까지처럼 영어 · 일본어 묶음으로 본다.
 * (서로의 낱말에 잘못 걸리지 않게: 일본어 CHEST 가 '练胸…痛' 에, 중국어 痛 이 '筋肉痛' 에 걸리던 것)
 * 응급 낱말(EMERGENCY)만은 route 에서 늘 모든 언어로 본다.
 */
const foreignOf = (t: string): readonly LangKeys[] => (HAN.test(t) && !KANA.test(t) ? [EN, ZH] : [EN, JA]);
const anyL = (t: string, f: (L: LangKeys) => boolean) => foreignOf(t).some(f);

export type Intent = 'emergency' | 'injury' | 'diet' | 'workout' | 'progress' | 'motivation' | 'app' | 'general';

/** 가슴 · 심장 — 운동 뒤 근육 이야기면 응급이 아니다 ("벤치 후 가슴 근육이 아파") */
const CHEST = /(가슴|흉부|심장).{0,12}(통증|아파|아프|아픔|조여|조이|답답|쥐어짜)|심장.{0,6}(두근|쿵쾅)/;
const MUSCLE_CTX = /근육|근육통|벤치|푸시업|팔굽|딥스|플라이|펌핑/;
/**
 * '가슴 운동 · 가슴 날' 은 가슴이 아프다는 말이 아니다(12/25) — "가슴 운동하면 어깨가 아파요" 에 119 안내가 나갔다. 지우고 본다.
 * 지운 뒤에도 가슴 이야기가 남으면("가슴 운동하다가 가슴이 조여요") 그대로 응급이다.
 */
const CHEST_DAY = /(?:가슴|흉부)\s?(?:운동|하는\s?날|날|데이|루틴|머신|프레스)|\bchest\s?(?:day|press(?:es)?|workouts?|exercises?|fl(?:y|ies)|machine|training|routine)\b|胸(?:の日|トレ|の(?:トレーニング|運動|筋トレ)|プレス)/gi;
const EMERGENCY = [
  /숨(이|을)?\s?(안|못)\s?쉬|숨\s?막혀|호흡\s?곤란/,
  /실신|기절|정신을?\s?잃|쓰러졌/,
  /(소변|오줌).{0,6}(콜라|갈색|검붉|붉|빨갛|빨간|빨개|피)/,
  // "콜라색 소변이 나와요" — 어순이 바뀌면 놓쳤다(12/25)
  /(?:콜라|갈색|검붉은?|붉은|빨간|핏)\s?(?:색|빛)?\s?(?:의\s?)?(?:소변|오줌)|피\s?(?:섞인\s?)?(?:소변|오줌)|혈뇨/,
  /횡문근/,
  /한쪽.{0,6}(마비|감각이?\s?없)|감각이\s?없|말이\s?어눌/,
  // 12/25 점검: '숨쉬기 힘들어요' 가 식단 · 운동 질문으로 갔다(유산소 이야기는 route 에서 뺀다) · 발작 · 머리를 부딪힌 뒤 어지럼
  /(체온|열)이?\s?4[0-2]\s?(도|℃|°)?/, /발작|의식(이|을)?\s?(없|잃|흐)|머리(를|에|가)?\s?.{0,8}(부딪|박았|박고|찧|맞았|맞고).{0,30}(어지|토|멍|졸|깜빡|기억|아파|아프)/,
  /쓰러질\s?(것|거|뻔)|정신이\s?(혼미|흐려)|(어지러|어질).{0,12}(토할|구토|쓰러)|(토할|구토).{0,12}(어지러|어질)/,
];

/** 숨쉬기 힘들다 — 달리다 찬 숨 · 배불러서 찬 숨은 뺀다 */
const BREATH = /숨\s?쉬(기|는\s?게|는\s?거)(가|도)?\s?(너무\s?|좀\s?|많이\s?)?(힘들|힘드|어려|버거|답답|불편)/;
const BREATH_OK = /달리|뛰|뛸|러닝|런닝|유산소|인터벌|버피|수영|계단|천국|호흡법|마스크|배\s?불|과식|너무\s?많이\s?먹|세트|스쿼트|데드|벨트|코로|입으로/;

/**
 * 루틴에서 종목이 빠졌다는 말 — '운동 조절' 로 어깨를 피하게 해 두고 "오늘 루틴에 왜 어깨가 빠졌어요?" 라고 물으면 탈구로 듣고 응급실로 보냈다(12/25).
 * "운동하다가 어깨가 빠졌어요" 는 다친 것이고, 아프다 · 못 움직인다는 말이 같이 있으면 그대로 다친 것으로 본다.
 */
const PART_OUT = '(?:어깨|팔꿈치|손목|손가락|무릎|고관절|발목)[가이는은만도]?\\s?(?:다\\s?|또\\s?)?빠졌';
const LEFT_OUT = new RegExp(`(?:루틴|플랜|계획|프로그램|종목|목록|리스트|스케줄|오늘\\s?운동)(?:에|에서|에는|에서는)\\s?(?:왜\\s?|오늘\\s?|갑자기\\s?){0,2}${PART_OUT}|왜\\s?(?:오늘\\s?|갑자기\\s?)?${PART_OUT}|${PART_OUT}[^.!?]{0,6}(?:루틴|플랜|종목|계획|오늘\\s?운동)에서?\\s?(?:[.!?~]|$)`);
const HURTING = /아프|아파|아픈|통증|못\s?(?:움직|들|펴)|움직일\s?수|부었|부어|멍|탈구|병원|응급/;
const listTalk = (t: string): string => (LEFT_OUT.test(t) && !HURTING.test(t) ? t.replace(/빠졌/g, '제외됐') : t);

/** 아플 수 있는 자리 — '부었다 · 돌아갔다 · 불편하다' 처럼 다른 뜻으로도 쓰는 말은 이 자리 바로 뒤에서만 부상으로 본다 */
const BODY = '(?:목|어깨|날개뼈|견갑|팔꿈치|팔|손목|손가락|허리|골반|고관절|사타구니|서혜부|엉덩이|꼬리뼈|허벅지|햄스트링|무릎|오금|종아리|정강이|발목|발바닥|발가락|발등|아킬레스)';
const ADV = '(?:(?:좀|조금|약간|너무|많이|살짝|계속|자꾸|요즘|요새|오늘|어제|원래|아직도?|갑자기|더|영|되게|엄청|진짜|완전|퉁퉁|팅팅)\\s?){0,3}';
/**
 * 아프다 · 다쳤다. 12/25: '아픈'("어깨 아픈데 오늘 뭐 해요?")이 빠져 있어 아픈 부위를 쓰는 종목을 그대로 권했다.
 * 자리 없이 쓰던 '부어 · 부었 · 꺾였 · 돌아갔 · 관절' 은 "오트밀에 우유 부어" · "의지가 꺾였어요" · "관절에 좋은 음식" 에 걸려 자리를 붙였다.
 */
const INJURY = new RegExp([
  '아파|아프|아픈|아픔|아픕|아팠|아플(?!까\\s?봐)',
  '통증|다쳤|다친|다침|부상|삐었|삐끗|접질|저려|저린|저림|저리|찌릿|시큰|쑤셔|쑤시(?!개)|쑤신|욱신|결려|결리|결림',
  '뚝\\s?소리|멍이?\\s?들|인대|디스크|탈구|골절|부러(?:졌|진|지|뜨)|염좌|파열|건초염|건염|관절염|근막염|오십견|(?:테니스|골프)\\s?엘보|연골.{0,4}(?:닳|손상|찢)',
  '담(?:이|에)?\\s?(?:걸|들었|들린|들렸|왔|온\\s|결)',
  `${BODY}쪽?(?:이|가|은|는|도)?\\s?${ADV}(?:부었|부어|부은|붓|꺾였|돌아갔|돌아간|불편|안\\s?좋|시려|시리|찝|집히|나갔|나간)`,
  `(?:목|어깨|허리|손목|발목|무릎|사타구니|서혜부|골반|고관절|아킬레스)쪽?(?:이|가)?\\s?${ADV}[땡당](?:겨|기|긴|김)`,
  '어깨가?\\s?빠(?:졌|진|질)', '반월판|협착|손목\\s?터널|수근관|좌골\\s?신경통',
  '(?:안|덜)\\s?나(?:았|아서|은)|낫지\\s?않|안\\s?낫',
].join('|'));
/** 지연성 근육통(DOMS)은 부상이 아니다 — 운동 의도로 답한다 */
const DOMS = /근육통|알\s?배|알이\s?배|뻐근/;
const JOINT = /관절|무릎|허리|어깨|손목|발목|팔꿈치|목이|목\s|고관절|찌릿|날카|붓|부었|부어|삐|저려|저림|저리|디스크/;
/**
 * 먼저 지우고 보는 말(12/25) — 아프지 '않다' · 예방 · 붓는 얼굴은 아픈 곳이 아니다.
 * "이제 무릎 안 아파요" 에 "무릎에 힘이 실리는 종목은 오늘 전부 빼고" 라고 답하고 '무릎이 아프다고 함' 을 다시 적던 것.
 */
const NOT_HURT: RegExp[] = [
  // "어제 무릎 아팠는데 오늘은 괜찮아요" — 지난 일이다(12/25 실제 AI 점검: 다시 '무릎이 아프다고 함' 을 적었다). '거의 · 아직 · 덜' 이면 아직 아픈 것. 아래 줄들이 '안 아파요' 를 먼저 지우지 않게 맨 앞에 둔다
  /아팠[가-힣]{0,3}(?![^.!?]{0,14}(?:거의|아직|덜|조금\s?괜))[^.!?]{0,14}(?:괜찮(?:아(?!질)|네|습|은데|고|다)|안\s?아[파프픈픕팠]|나았|나아졌|멀쩡|없어졌)[가-힣]*/g,
  /소리(만|는|가)?[^.!?]{0,10}(안\s?아[프파픈픕]|통증[은이]?\s?없)[가-힣]*/g,
  /안\s?아[프파픈픔픕플팠][가-힣]*/g,
  /아프(지|진|지는|지도)\s?(않|안)[가-힣]*/g,
  /아픈\s?(데|곳|부위|덴)[가-힣]{0,2}\s?(딱히|전혀|하나도)?\s?없[가-힣]*/g,
  /(통증|저림|결림)[이은도]?\s?((이제|전혀|다|싹|거의|완전히|하나도)\s?)*(없|사라|가셨|가라앉)[가-힣]*/g,
  /(부상|통증|다치|다칠|관절염)[가-힣]{0,2}\s?(예방|방지|위험|걱정|조심|안\s?(당|나|생|다)|없이|않(게|고|으려|도록))[가-힣]*/g,
  /안\s?다(치|칠|쳤)[가-힣]*/g,
  /(얼굴|눈|볼|턱|아침)[가-힣]{0,2}[^.!?]{0,6}(붓|부었|부어|부은|부기)[가-힣]*/g,
];
/**
 * 가족 · 친구가 아프다는 말(12/25) — 회원이 아픈 것처럼 답하고 회원 메모에 '허리가 아프다고 함' 을 적었다.
 * "친구가 밀어서 어깨가 아파요" 는 회원 이야기다: 사람 바로 뒤에 부위가 오거나 '아프대요 · 아프시대요' 처럼 옮긴 말일 때만.
 */
const WHO = '(?:친구|동생|형|누나|오빠|언니|엄마|아빠|어머니|아버지|부모님|할머니|할아버지|남편|아내|와이프|여자\\s?친구|남자\\s?친구|여친|남친|아들|딸|동료|선배|후배|동기|선임|후임|아이|애기)';
const OTHER_HURT = [
  new RegExp(`(?<![가-힣])(?:제\\s?|우리\\s?|내\\s?)?${WHO}(?:이|가|은|는|께서|도|의|네)?\\s?(?:(?:요즘|요새|오늘|어제|자꾸|계속|좀|많이|오른쪽|왼쪽)\\s?){0,3}${BODY}`),
  new RegExp(`(?<![가-힣])${WHO}[^.!?]{0,24}(?:아프(?:대|시대|시다|다네|다고\\s?(?:해|하)|신데|세)|아파하|다쳤(?:대|다네|다고\\s?(?:해|하)|다는)|다치셨|수술(?:했대|하셨))`),
  /\bmy (?:friend|brother|sister|mom|mum|mother|dad|father|wife|husband|girlfriend|boyfriend|son|daughter|grand(?:ma|pa|mother|father)|co-?worker)(?:'s)?\b(?![^.!?]*\bmy (?:shoulder|back|knee|wrist|ankle|elbow|hip|neck)\b)/i,
  /(?:友達|友人|弟|妹|兄|姉|母|父|祖母|祖父|おばあ|おじい|妻|夫|彼女|彼氏|息子|娘)(?:さん|ちゃん)?[がはの][^。！？]{0,8}(?:肩|膝|ひざ|腰|手首|足首|肘|首|股関節)/,
  /(?:朋友|弟弟|妹妹|哥哥|姐姐|妈妈|爸爸|奶奶|爷爷|外婆|外公|老婆|老公|女朋友|男朋友|儿子|女儿|同事)(?:的|说)?[^。！？]{0,6}(?:肩|膝|腰|脖|手腕|脚踝|手肘|胳膊)/,
];
/** 회원 자신이 아니라 다른 사람 몸 이야기인가 */
export const aboutOther = (t: string): boolean => OTHER_HURT.some((r) => r.test(t)) && !/(?<![가-힣])(?:저도|나도|제가|내가|저는|나는)\s/.test(t);
/** 아픈 것을 참고 해도 되냐 — "참고 하면 안 돼요?" 를 '무엇을 참고하라는 건지' 로 읽었다. 앞에서 아프다고 했을 때만 본다 */
const PUSH_ON = /(?:^|[^가-힣]|그냥\s?|좀\s?|꾹\s?)참(?:고|으면서|아가며|으며)\s?(?:그냥\s?|계속\s?|좀\s?)?(?:하|해|운동|계속|들|할|버)|그냥\s?(?:계속\s?)?(?:하면|해도)\s?(?:안\s?(?:돼|되)|돼|되)/;
const REFER = /(?:영상|자료|사진|글|블로그|유튜브|책|표|앱|그거|이거|이걸|그걸)(?:을|를|만|도)?\s?참고/;

/** 몸이 아픈 날(감기 · 두통 · 배탈 · 숙취 …) — 다친 게 아니라 '오늘 해도 되나' 의 문제다. 답의 기준은 know.ts 의 '몸이 아픈 날' */
export const SICK = /감기|몸살|독감|코로나|기침|콧물|가래|오한|두통|머리(가|도)?\s?(좀\s?|너무\s?|계속\s?)?(아[파프픈플]|띵|지끈)|열(이|도)?\s?(나(?!게)|났|있|펄펄|올라)|3[7-9](\.\d)?\s?도|배(가|도)?\s?(좀\s?|너무\s?|계속\s?)?아[파프픈플]|복통|설사|장염|체했|(?<![가-힣])속(이|도)?\s?(안\s?좋|아[파프픈플]|울렁|메스)|토할|구역질|메스꺼|생리통|숙취|술이?\s?(덜|안)\s?깼|어지러|어질|현기증|저혈당/;
/** 이 말이 같이 있으면 감기 · 배탈이 아니라 정말 다친 것 */
const PAIN_PART = new RegExp(`(?:어깨|팔꿈치|손목|허리|고관절|사타구니|무릎|발목)[^.!?]{0,8}(?:아파|아프|아픈|통증|삐|시큰|찌릿|붓|부었|부어|부은)`);

/** 힘 나는 말 · 쓴소리를 해 달라(12/26, coach/lineTalk.ts) — '운동 명언 하나 해줘' 가 '운동' 때문에 운동 답으로 가지 않게. '가슴 자극' 은 운동 이야기라 '말 · 글' 이 붙은 것만 */
const CHEER_ME = LINE_WORDS;

const KEYS: Record<'diet' | 'workout' | 'progress' | 'motivation' | 'app', RegExp[]> = {
  progress: [/체중|몸무게|살이|살\s?찌|찌는|쪘/, /안\s?빠|안\s?늘|안\s?줄|정체|그대로(?!\s?(해|하|가|진행))|들쑥날쑥/, /언제쯤|언제\s?(빠|되|목표|보일|도달)|목표까지|예상|복근\s?보/,
    /살\s?(빼|뺄)|빼고\s?싶|감량|진행|체지방률?|속도|잘하고\s?있|퍼센트|몇\s?%|어디쯤|얼마나\s?왔|인바디|근육량/, /빠졌|빠지|늘었|늘어|줄었|배만\s?나|배가\s?나/, /체크인/],
  diet: [/먹|식단|칼로리|kcal|단백질|탄수|지방|식사|끼니|배고(프|픈|파)|허기|식욕|폭식|과식|음식|영양제|입맛/, /밥|메뉴|간식|야식|배달|외식|회식|편의점|치팅|약속|삼겹살|고기|국밥|수분|물\s?(하루|얼마|몇)/, /(?<!수)술|음주|맥주|소주/, /치킨|라면|피자|햄버거|과자|빵|떡볶이|탄산|콜라|커피|과일/,
    /보충제|프로틴|쉐이크|닭가슴살|계란|고구마|우유|유제품|두유|소화/, /아침|점심(?!\s?시간에?\s?(?:\d|운동|헬스|짬))|저녁(?!\s?시간에?\s?(?:\d|운동|헬스))/],
  workout: [/운동|루틴|프로그램|분할/, /세트|반복|횟수|중량|무게|무겁|가볍|RPE|1RM/i, /자세|폼/, /스쿼트|벤치|데드|풀업|턱걸이|푸시업|팔굽|(?<![그이저])런지|로우|프레스|컬|딥스|플랭크|랫풀|풀다운|힙\s?쓰러스트|필라테스|요가|레이즈|사레레|레터럴/,
    /그립|엄지|썸리스|스트랩|반동|승모|광배|삼각근|둔근|햄스트링/,
    /걸음|사이클|줄넘기|철봉|오늘\s?(뭐|무슨)\s?(해|운동)/,
    // 다른 운동(12/14: "토요일 아침에 축구해요" 가 '아침' 때문에 식단으로 갔다)
    /축구|풋살|농구|야구|수영|등산|테니스|배드민턴|클라이밍|복싱|주짓수|골프|자전거|마라톤/, /대체|기구|덤벨|바벨|머신|밴드|맨몸|헬스장|홈트/, /휴식|쉬는\s?(날|시간)|쉬(어|고|면|었|지)|근육통|알\s?배|스트레칭|워밍업|부위/,
    // 몸 상태 · 시간(12/25) — 'general' 로 새면 종목표도 컨디션 기준도 없이 답했다
    /컨디션|몸이?\s?(무거|찌뿌|으슬|처지|안\s?좋)|못\s?(잤|자고)|잠을?\s?(거의|설|조금|못|안)|밤을?\s?(샜|새|꼬박)|수면\s?부족|생리\s?(중|통|기간|때문)|(임신|출산)(?![^.!?]{0,10}다이어트)|(관절|무릎|어깨|손목|발목|허리)[가-힣]{0,2}\s?[^.!?]{0,6}소리|예방|보강/, /가슴|등\s|어깨|팔|하체|엉덩이|복근|코어|이두|삼두|종아리|허벅지|종목|크런치/],
  motivation: [/힘들|귀찮|의욕|포기|싫|지쳤|지친|자신\s?없|못\s?하겠|스트레스|게을|게으|작심삼일|동기|우울|짜증|멘탈|재미\s?없|시간이\s?없|때려치|그만두|피곤|지겹/, CHEER_ME],
  app: [/앱|어플/, /버튼|화면|메뉴\s?(가|에)/, /구독|결제|환불|해지|알림|설정|로그인|로그아웃|탈퇴|지우는|삭제/],
};
/** 이 말이 있으면 그 의도에 2점 더 — 단어 하나로 결정되는 강한 신호 */
const STRONG: Partial<Record<keyof typeof KEYS, RegExp>> = {
  motivation: new RegExp(`의욕|포기|싫|귀찮|지쳤|지친|자신\\s?없|게으|게을|작심삼일|재미\\s?없|시간이\\s?없|멘탈|${CHEER_ME.source}`),
  diet: /굶|단식|거르|식욕|치팅|폭식|과식|콜라|사이다|탄산|음료|마셔도|뭐\s?(사요|사\s?먹|먹어요|먹을까|먹죠|시켜)/,
  app: /어디서|어디\s?있|어디예요|어디에서|어디야|버튼|화면|탭은|탭에서|수정은|수정하려면|바꾸려면|해지|설정/,
};
const ORDER: (keyof typeof KEYS)[] = ['progress', 'diet', 'workout', 'motivation', 'app'];

/**
 * 운동 중 "팔만 아파요 · 승모가 먼저 써져요" — 다친 게 아니라 다른 근육이 먼저 개입한다는 말(자극 · 그립 문제).
 * 종목 · "할 때" 와 함께 나오면 부상 안내 대신 운동 답으로 보낸다. 관절(허리 · 어깨 · 무릎 · 손목)은 여기 넣지 않는다.
 */
const TARGET_FEEL = /(팔|이두|전완|팔뚝|승모|손아귀|악력)(만|이|가)?\s?(먼저\s?)?(아파|아프|써져|쓰여|당겨|당기|타|펌핑|지쳐|털려|터져)/;
const LIFT_CTX = /랫\s?풀|풀다운|로우|풀업|턱걸이|컬|레이즈|사레레|프레스|데드|할\s?때|하면/;

/** 아픈 부위를 빼고 운동을 짜 달라는 말 — 고정 안내 대신 운동 답(부상 부위 제외)으로 */
const AROUND = /빼고|말고|피해서|피하는|제외|대신|안\s?쓰는|없이\s?할/;

/**
 * 아프지만 '그럼 뭘 하나' 를 물었다(12/25) — 고정 안내("그 부위를 쓰지 않는 종목만 하세요")로는 할 운동을 모른다.
 * 심한 신호(부었다 · 뚝 소리 · 저리다 · 부러졌다)가 같이 있으면 고정 안내가 먼저다.
 */
const ASKS_PLAN = /뭐\s?(해|하|할)|뭘\s?(해|하|할)|무슨\s?(운동|종목)|어떤\s?(운동|종목)|할\s?수\s?있는|해도\s?되는\s?(운동|종목|거|게|것)|(운동|종목|루틴)\s?(좀\s?)?(추천|알려|짜)|바꿔|바꿀/;
const SERIOUS = /뚝\s?소리|부었|부어\s?(올|있|서)|부은|붓기|멍이?\s?들|저려|저린|저림|저리|찌릿|탈구|골절|부러(졌|진)|파열|찢어(졌|진)|인대|감각|못\s?(움직|걷|걸|펴|굽히|들겠)|깁스/;

/**
 * "어깨 안 빼도 됨"(1/1 의견) — 아픈 곳을 빼고 짜 주던 것을 그만두라는 말. 전에는 운동 답으로 가면서도 앞에서 한 아프다는 말 때문에 계속 뺐다.
 * 묻는 말("안 빼도 돼요?")은 아니다. 부위를 말했거나 앞에서 아프다고 한 대화에서만 본다.
 */
const KEEP_PART = /안\s?빼도|빼지\s?않아도|빼지\s?(?:마|말)|뺄\s?(?:필요|정도|것\s?까진|거\s?까진)[^.!?]{0,6}(?:없|아니|아냐|아님)|\b(?:don'?t|do not|no need to|you don'?t (?:have|need) to) (?:remove|drop|cut|take out|exclude)\b|外さなくて|外さないで|(?:不用|不需要|别)(?:去掉|避开|换掉|删)/i;
const KEEP_Q = /(?:돼|되|될까|되나|괜찮)[가-힣]{0,3}\s?\?|(?:되나요|될까요|괜찮을까요|되죠)|\?\s*$|？\s*$|いいですか|吗/;

/** 오늘 쓸 시간을 숫자로 말했다 · 짧게 하고 싶다 — '시간이 없' 만 보면 의욕 답(아주 작은 행동)으로 갔다 */
const SHORT = /\d{1,3}\s?분\s?(밖에|만(?!에)|안에|안으로|컷|짜리|이면|뿐)|\d{1,2}\s?시간\s?(할\s?수|안에|이면|정도|있|비어|빈)|^(오늘(은|도)?\s?)?시간이?\s?(별로|얼마|많이|너무|진짜)\s?(없|안\s?남)|(한|1)\s?시간\s?(밖에|만|안에|안으로|뿐)|시간이?\s?(별로\s?)?(없|모자|부족).{0,8}(짧|빨리|줄여|뭐|어떤)|(짧게|빨리|금방|후딱|얼른)\s?(하고\s?(싶|갈|가)|끝내|할\s?수)/;
/**
 * 앱 쓰는 법 · 고장 · 요금을 물었다(12/25) — '휴식 알림이 늦게 와요' 가 '휴식' 때문에 운동 답으로, '오류 신고하고 싶어요' 는 일반 답으로 갔다.
 * 비슷한 글자는 거른다: 햄버그 · 전문의 · 벤치 맥스(1RM) · 신발 신고.
 */
const APP_ASK = new RegExp([
  '알림', '오류|(?<!햄)버그|에러', '(?<!전)문의\\s?(?:하|할|드리|를|처|사항)', '의견[을은]?\\s?(?:어디|보내|남기|드리|전달)',
  '(?:초대|할인|프로모션)\\s?코드|쿠폰', '프리미엄|요금제|유료\\s?(?:플랜|기능|버전)',
  '(?:목표\\s?몸|프로젝트)[을를은는]?\\s?(?:다시\\s?(?:고|정|선)|바꾸|바꿀|바꿔|변경|고르|고를|취소|새로)',
  '(?:다크|라이트|화면)\\s?모드', '말투|(?:반말|존댓말|존대)(?:로|을|좀)?\\s?(?:해|하|써|바꿔|말해|답)', '삼성\\s?헬스|애플\\s?(?:건강|헬스|워치)|갤럭시\\s?워치|헬스\\s?커넥트|건강\\s?앱|워치\\s?(?:연결|연동)',
  '(?:사진|바코드)(?:으로|로)?[^.!?]{0,12}(?:기록|넣|찍|담)[^.!?]{0,10}(?:어떻게|어디|방법|하려면|되나|돼요)',
  '기록[을은이도]?\\s?[^.!?]{0,8}(?:고치|고칠|고쳐|수정|지우|지워|지울|삭제)',
].join('|'));
/**
 * 앱 안의 기능이 서로 이어지는지 물었다(12/28) — "식단 탭이랑 연결 안 돼?" 에 코치가 "연결이 안 된다" 고 틀리게 답했다. 답은 care.ts 의 link.
 * 이름만 부른 것("식단 기록 보고 조언해 줘")과 기기 · 통신 이야기("워치 연결이 안 돼"), 운동을 이어 하는 말("유산소랑 근력 연결해서")은 아니다.
 */
const LINK = [
  // 탭 · 기록이 이어지나
  /(?:식단|음식|먹은|운동|코치|체중|탭)[^.?!]{0,10}(?:탭|기록|일지)[^.?!]{0,12}(?:연결|연동|동기화|이어(?:지|져|진))(?!\s?(?:해서|하여|시켜서|동작))/,
  /(?:코치|여기|채팅|대화)(?:님)?(?:이랑|랑|하고|와|과|는|가|에서)?\s?[^.?!]{0,6}(?:식단|운동)(?:이랑|하고|과|이|은)?\s?(?:서로\s?)?(?:안\s?|못\s?)?(?:연결|연동)(?!\s?(?:해서|하여|시켜서|동작))/,
  /^(?:이거\s?|근데\s?|그럼\s?)?식단(?:(?:이랑|하고|과)\s?운동(?:이랑|하고|이|은)?|이랑은?|하고|에|과|은|이)?\s?(?:서로\s?)?(?:안\s?|못\s?)?(?:연결|연동)(?!\s?(?:해서|하여|시켜서|동작))/,
  // 코치가 짜 준 것이 식단 탭에 들어가나
  /(?:이거|이걸|그거|그걸|이\s?식단|그\s?식단|이\s?메뉴|방금|아까|(?:짜|추천해|알려|제안해)\s?준)[^.?!]{0,14}식단\s?(?:탭|기록)[^.?!]{0,8}(?:담|넣|저장|추가|기록|들어|옮|보내|등록|반영|넘어)/,
  /(?:짜|추천해|알려|제안해)\s?준\s?(?:식단|끼니|메뉴|거|것|건)(?!대로)[^.?!]{0,8}(?:(?:저장|기록|등록|반영)(?:\s?(?:안\s?)?(?:되|돼|할|해|하)|이)|담(?:아|기)|들어가)/,
  /(?:이|그)\s?(?:식단|메뉴)[을를은]?\s?(?:기록|저장|등록)(?:\s?(?:안\s?)?(?:되|돼|할|해|하))/,
  /(?:짜|추천해|골라)[^.?!]{0,6}식단\s?(?:탭|기록)에[^.?!]{0,6}(?:담|넣|저장|추가|등록)/,
  // 코치가 기록을 볼 수 있나 — '어디서 봐요' 는 화면을 찾는 말이다
  /^(?!.*(?:어디|어떻게)).*(?:식단|먹은|음식|운동|체중)[^.?!]{0,6}(?:기록|탭|거|것|걸|게)[^.?!]{0,8}(?:볼\s?수\s?(?:있|없)|못\s?(?:봐|보)|보고\s?있(?:어|나|는|니|죠|지)|보이(?:세요|시나|나요|니|냐|죠)|보시나|보나요|읽을\s?수)/,
  // 영어
  /\b(?:diet|food|meals?|nutrition|workouts?|training|coach)\b[^.?!]{0,12}\b(?:tabs?|logs?|diary|page|section|records?)\b[^.?!]{0,16}\b(?:connect\w*|link(?:ed|s)?|sync\w*|integrat\w*)\b/i,
  /\b(?:connect(?:ed|s)?|link(?:ed|s)?|sync(?:ed|s)?|integrated)\b[^.?!]{0,8}\b(?:to|with)\b[^.?!]{0,10}\b(?:diet|food|meal|nutrition|workout|training|coach)\b[^.?!]{0,3}\b(?:tab|log|diary|page|section|records?)\b/i,
  /^(?!.*\bwhere\b).*\b(?:can|do|are) you\b[^.?!]{0,8}\b(?:see|seeing|read|access|view)\b[^.?!]{0,6}\b(?:my (?:diet|food|meals?|nutrition|workouts?|training)(?: (?:tab|log|diary|records?|history))?|what i (?:ate|eat|log))(?: (?:here|too|now|in the app|today))?\s*[?.!]*$/i,
  /\b(?:add|save|log|put|send|move)\b[^.?!]{0,4}\b(?:this|that|it|the (?:meal|plan))\b[^.?!]{0,10}\b(?:to|in|into)\b[^.?!]{0,5}\b(?:diet|food|meal)\b[^.?!]{0,2}\b(?:tab|log|diary)\b/i,
  // 일본어
  /(?:食事|運動|コーチ|食べた)[^。？?]{0,8}(?:タブ|記録)[^。？?]{0,10}(?:連携|連動|つなが|繋が|リンク|同期|反映)/,
  /^(?!.*どこ).*(?:食事|運動|食べた)[^。？?]{0,4}(?:記録|もの)[^。？?]{0,6}(?:見え(?:ます|る|て)|見られ|見れ(?:ます|る)|見ることができ|見てい(?:ます|る)|読め(?:ます|る))/,
  /(?:これ|それ|この|その|提案|作ってくれた)[^。？?]{0,12}食事(?:タブ|の?記録)に[^。？?]{0,6}(?:追加|登録|保存|入れ|記録|反映)|(?:作ってくれた|提案してくれた)(?:食事|献立|メニュー)[はがを]?(?:記録|保存|登録)(?:され|でき)/,
  // 중국어
  /(?:饮食|训练|教练|吃的)[^。？?]{0,6}(?:页面?|栏|标签|记录|界面|板块)[^。？?]{0,10}(?:连接|关联|同步|打通|联动|连着|相连|互通|连不上|连起来)/,
  /^(?!.*哪).*(?:能|可以|会)[^。？?]{0,4}(?:看到|看见|看|读取)[^。？?]{0,4}(?:我的?)?(?:饮食|训练|吃)[^。？?]{0,3}(?:记录|了什么|的东西)/,
  /(?:这个|这份|这顿|刚才|你给|你推荐)[^。？?]{0,10}(?:加|存|记|放|添加|保存)(?:到|进|入|在)[^。？?]{0,3}饮食/,
];
const LINK_OUT = /워치|건강\s?앱|헬스\s?커넥트|삼성\s?헬스|애플|갤럭시|가민|핏빗|블루투스|와이파이|인터넷|네트워크|체중계|인바디|인스타|카톡|실패|끊|오류|에러|watch|health connect|apple health|samsung|garmin|fitbit|bluetooth|wi-?fi|internet|\bscale\b|failed|\berror|ウォッチ|ヘルスケア|体重計|エラー|切れ|失敗|手表|蓝牙|网络|体重秤|失败|报错/i;
export const linkAsk = (text: string): boolean => { const t = text.replace(/\s+/g, ' ').trim(); return !LINK_OUT.test(t) && LINK.some((r) => r.test(t)); };
/** 끼니도 함께 짜 달라고 했다 — 그때는 식단 답을 주고 연결 이야기는 <care> 로만 얹는다. '짜 준 식단' 은 이미 받은 것 */
const MEAL_TOO = /(?:짜|골라|추천해|구성해)\s?(?:서|줘|주세요|주시|줄래|주고|봐)|\b(?:make|give|plan|suggest|build) me\b|作って(?!くれた)|考えて|(?:帮我|给我)[^。？?]{0,4}(?:搭配|安排|做|推荐|配)/i;

/** 하기 싫다는 말이 중심이면 시간 이야기가 있어도 의욕 답 */
const GIVE_UP = /의욕|포기|싫|귀찮|지쳤|지친|자신\s?없|게으|멘탈|때려치/;
/** 먹는 것을 물었다 — 아픈 곳 · 감기 이야기가 앞에 있어도 답은 음식이다 */
const FOOD_ASK = /(뭐|뭘|무엇|무슨|어떤)\s?[^.!?]{0,6}(먹|마시|마셔|음식|식단|영양제|보충제)|(먹|마셔|마시)[가-힣]{0,3}\s?(도|면)\s?(되|될|돼|괜찮|살|좋|찌)|(음식|영양제|보충제)[^.!?]{0,12}(좋|추천|있|뭐|도움)/;

/** 지금 어지럽다 — 쓰러질 것 같다 · 토할 것 같다는 위에서 응급으로 갔다 */
export const DIZZY = /어지러|어질(?!러)|현기증|핑\s?돌|눈앞이\s?(?:캄캄|하얘|하얗|노래|까매)|\bdizz|\blight-?headed|めまい|ふらふら|クラクラ|头晕|头昏|眼前发黑/i;

export interface Routed {
  intent: Intent;
  /** 아픈 곳을 말했다 — 답에서 그 부위를 쓰는 운동을 빼야 한다 */
  injury: boolean;
  /** 다 나았다고 한 부위(말한 그대로의 이름). 부위 없이 "이제 안 아파요" 면 []. 나았다는 말이 없으면 없음 */
  healed?: string[];
  /** 앞에서 아프다고 한 말 — "참고 하면 안 돼요?" 처럼 부위가 없는 되물음에 그 부위로 답한다 */
  about?: string;
}

/** 먹은 뒤 배 · 속이 아프다는 말 — 다친 게 아니라 식단 이야기다(12/14: "우유 마시면 배가 아파요" 가 부상 안내로 갔다) */
const GUT = /(배|속|위|장)(가|이|도)?\s?(아파|아프|아픔|불편|더부룩|쓰려|쓰리)|소화|복통|설사|체했/;
/** 머리가 아프다는 말 — '그 부위 운동을 빼라'는 부상 안내가 맞지 않는다(부딪힌 것 · 목 통증은 그대로 부상) */
const HEAD = /머리가?\s?(너무\s?|좀\s?|자꾸\s?|계속\s?)?(아파|아프|아픔|띵|지끈|깨질)|두통|숙취/;
const HEAD_HIT = /부딪|박았|박고|찧|맞았|맞고|다쳤|다침/;
/** '관절에 좋은 음식' — 아픈 게 아니라 먹을 것을 묻는 말 */
const GOOD_FOR = /(관절|인대|연골|뼈|디스크|붓기|부기|근육통|염증)(에|이나|에는)?\s?(좋은|도움|빼는|빼주|빠지는)/;
/** '라면 먹고 얼굴이 부었어요' — 짠 음식 이야기(다친 붓기가 아니다) */
const PUFFY = /(얼굴|눈|눈두덩|몸|온몸)(이|가|도)?\s?(퉁퉁\s?|좀\s?|많이\s?|너무\s?)?(붓|부어|부었|부은)/;
const HURTS = /아파|아프|아픔|통증|다쳤|다침|찌릿|저려|저림|부었|부어/;
const FOOD_CTX = /먹|마시|마셔|음식|우유|유제품|밀가루|커피|단백질|쉐이크|프로틴|식사|끼니/;
/** 아픈 곳을 말한 문장인가(근육통 제외) — 앞선 대화에서 말한 부상을 이어 가는 데 쓴다 */
export function mentionsInjury(text: string): boolean {
  const t = listTalk(text.replace(/\s+/g, ' '));
  if (GUT.test(t) && FOOD_CTX.test(t) && !JOINT.test(t)) return false;
  if (GOOD_FOR.test(t) && !HURTS.test(t)) return false;
  if (PUFFY.test(t) && FOOD_CTX.test(t)) return false;
  if (HEAD.test(t) && !HEAD_HIT.test(t) && !JOINT.test(t)) return false;
  if (SICK.test(t) && !PAIN_PART.test(t)) return false;
  const k = strip(t, NOT_HURT);
  if (INJURY.test(k) && !(DOMS.test(k) && !JOINT.test(k))) return true;
  return anyL(t, (L) => {
    if (L.SICK.test(t) && !L.PARTS.some(([re]) => re.test(t))) return false;
    const s = strip(t, L.NOT_HURT);
    return L.INJURY.test(s) && !(L.DOMS.test(s) && !L.JOINT.test(s));
  });
}
const strip = (t: string, res: readonly RegExp[]): string => res.reduce((s, r) => s.replace(r, ' '), t);

/** "이제 안 아파요 · 다 나았어요 · 통증이 없어졌어요 · 무릎은 괜찮아졌어요" — '거의 · 아직 · 덜' 이 앞에 있거나 묻는 말이면 아니다 */
const HEALED = new RegExp([
  '안\\s?아(?:파(?!질)|픈데|픕니다|프네|프다|프고|프니까|프거든|팠)',
  '아프지\\s?않(?:아|네|다|은데|습|고)',
  '통증[이은도]?\\s?(?:(?:이제|다|싹|완전히)\\s?)*(?:없어졌|없어진|사라졌|사라진|가셨|없어요|없네|없습|없는데)',
  '(?:다|완전히|싹|이제|이젠)\\s?나(?:았|은\\s?(?:것|거|듯))',
  '회복\\s?(?:됐|되었|했|완료)',
  `(?:이제|이젠|많이|다)\\s?괜찮(?:아(?!지)|네|습|은데)|괜찮아졌|괜찮아진|${BODY}(?:은|는)\\s?괜찮(?:아요|은데|습)`,
  // 아팠는데 오늘은 괜찮다 — '오늘 컨디션 괜찮아요' 는 아니다
  '아팠[가-힣]{0,3}[^.!?]{0,10}(?:오늘|지금|이제|아침엔|아침에는)?(?:은|는)?\\s?(?:좀\\s?|다\\s?)?(?:괜찮(?:아(?!질|지)|네|습|은데|고)|멀쩡)',
].join('|'), 'g');
const NOT_YET = /(거의|아직|덜|안\s?나)\s?[가-힣\s]{0,4}$/;

/** 나았다고 한 부위 — 없으면 null. "어깨는 이제 안 아픈데 무릎이 아파요" → ['어깨'] */
export function healedIn(text: string): string[] | null {
  const t = text.replace(/\s+/g, ' ').trim();
  const out = new Set<string>();
  let said = false;
  const scan = (re: RegExp, cut: RegExp, parts: [RegExp, string][], notYet: RegExp | null) => {
    for (const m of t.matchAll(re)) {
      const upto = t.slice(0, m.index);
      if (notYet?.test(upto) || /^[^.!。？?]{0,4}[?？]/.test(t.slice(m.index + m[0].length)) && !/데|아서|지만/.test(t)) continue;
      said = true;
      // 바로 앞 마디(앞 문장 · 앞의 '아파요' 뒤)와 이 말 안에서만 부위를 찾는다
      const seg = upto.split(cut).pop() ?? '';
      for (const [r, name] of parts) if (r.test(`${seg}${m[0]}`)) out.add(name);
    }
  };
  scan(HEALED, /[.!?,~]|아파[가-힣]*|아픈[가-힣]*|아프고|근데|그런데|하지만/, PARTS, NOT_YET);
  if (!said) for (const L of foreignOf(t)) scan(L.HEALED, /[.!?,;。！？、，]|\bbut\b/i, L.PARTS, null);
  return said ? [...out] : null;
}

export function classify(text: string): Intent {
  return route(text).intent;
}

/**
 * 아프다는 말에 이것이 붙으면 '그 부위를 빼고 운동하세요' 로 끝내지 않고 바로 확인하라고 안내한다(12/25).
 * ① 허리 · 목이 아프면서 다리(팔) 힘이나 소변 · 대변이 달라진 것 ② 방금 부러지거나 빠진 것 같은 것 ③ 다친 뒤 딛지도 움직이지도 못하는 것.
 * 하체 운동 뒤 다리가 풀린 것 · 예전에 부러졌던 것은 아니다.
 */
const HURT = '[^.!?]{0,8}(?:아프|아파|아픈|아픕|통증|다쳤|다치|다친|삐|디스크|저리|저려|저린)';
const WEAK = '[^.!?]{0,6}힘이?\\s?(?:안\\s?들어|빠지|빠져|빠졌|빠진|없)';
const LOW_BACK = new RegExp(`(?:허리|척추)${HURT}`);
const NECK = new RegExp(`(?<![가-힣])목${HURT}`);
const LEG_WEAK = new RegExp(`(?:다리|발|하체)${WEAK}`);
const ARM_WEAK = new RegExp(`(?:팔|손)${WEAK}`);
const TOILET = /(?:소변|오줌|대변)[^.!?]{0,8}(?:안\s?나|못\s?(?:참|가리|보)|새(?:요|는|고|어)|지[려리렸]|조절)/;
const BACK_EN = /\b(?:back|neck|spine)\b[^.!?]{0,20}\b(?:hurts?|hurting|pain\w*|injur\w*|ach\w*)|\b(?:pain|hurt|injured)\b[^.!?]{0,14}\b(?:back|neck|spine)\b/i;
const NERVE_EN = /\bcan'?t (?:pee|urinate|control my (?:bladder|bowels?))|\bincontinen|\blost control of my (?:bladder|bowels?)|\blegs? (?:feels?|are|is|went|gets?|getting|going) (?:so |really |very )?weak|weakness in my legs?/i;
const NERVE_JA = /(?:足|脚|下半身)[^。！？]{0,4}力が入(?:ら|り)|(?:尿|おしっこ|便)[^。！？]{0,4}(?:出な|出ま|出に|漏れ|我慢でき)/;
const NERVE_ZH = /(?:腿|脚)[^。！？]{0,4}(?:没力|无力|没劲|使不上|发软)|(?:大小便|小便|尿)[^。！？]{0,3}(?:失禁|憋不住|不出|排不|解不)|尿不出/;
/** 걷지 못한다 — "오래 못 걸어요" 는 아니다 */
const CANT_WALK = '(?:(?<!(?:오래|많이|빨리|멀리)\\s?)못\\s?(?:걷|걸|딛|디디)|걷지(?:도|를|는)?\\s?못|(?:걸을|디딜)\\s?수\\s?(?:가\\s?)?없)';
/** 부러지거나 빠지거나 끊어진 일 — 예전 일이면 아니다 */
const BROKE = [
  /부러진\s?(?:것|거|듯)|(?:방금|지금|아까)[^.!?]{0,14}(?:부러졌|빠졌|탈구)|(?:어깨|팔꿈치|손가락|무릎)[가이]?\s?빠진\s?(?:것|거|듯)/,
  // 실제 AI 점검(12/25)에서 "그 부위를 쓰지 않는 종목만 하세요" 로 답한 것 — "어깨가 빠졌어요" · "발목에서 뚝 소리 나고 못 걷겠어요". '딱 하고' 는 흔한 말이라 소리일 때만
  /(?:어깨|팔꿈치|손목|손가락|무릎|고관절|발목|턱)[가이]?\s?(?:또\s?|다시\s?|완전히\s?)?빠졌(?:어|습|네|다|는데|나|던\s?것)/,
  /(?:(?:뚝|퍽|툭)\s?(?:소리|하고|하더니|하면서|했|하는)|(?:딱|빡|빠직|우두둑|우드득|뿌드득)\s?(?:하는\s?)?소리)[^.!?]{0,24}(?:못\s?(?:걷|걸|딛|디디|움직|들|펴|굽)|(?:걸을|움직일|디딜|들)\s?수\s?(?:가\s?)?없|부었|부어|멍(?:이|\s?들|\s?생))/,
  /\b(?:think|feels? like)\b[^.!?]{0,20}\b(?:i (?:broke|fractured|dislocated)|is (?:broken|fractured|dislocated))|\b(?:might|may) have (?:broken|fractured|dislocated)|\bjust (?:broke|fractured|dislocated)/i,
  /\b(?:shoulder|elbow|knee|finger|kneecap|hip)\b[^.!?]{0,14}\b(?:(?:popped|came|went) out\b(?! of (?:my|the|today'?s?) (?:plan|routine|workout|list|program))|is out of (?:its |the )?(?:socket|place|joint)\b)|\b(?:pop|snap|crack)(?:ped)?\b[^.!?]{0,40}\b(?:can'?t|cannot|unable to) (?:walk|stand|move|put weight)/i,
  /(?:折れた|骨折した|脱臼した|外れた)(?:かも|気が|みたい|よう|と思)|(?:肩|肘|膝|指)[がは]?(?:外れた|抜けた)|(?:ブチッ|ポキッ|バキッ|プチッ|音がし)[^。！？]{0,16}(?:歩け|動かせ)(?:ない|ません)/,
  /(?:好像|可能|感觉|刚)[^。！？]{0,8}(?:骨折|断了|脱臼)|(?:肩膀|肩|胳膊肘|膝盖|手指)[^。！？]{0,4}(?:掉出来|脱出来|错位)|(?:咔|啪|响了?一声)[^。！？]{0,14}(?:走不了|动不了|不能走|不能动)/,
];
/** 지금도 걷지 못한다 · 붓고 뜨겁다 — 다친 지 몇 주가 지났어도 지금 그렇다면 오늘 확인할 일이다 */
const BAD_NOW = [
  new RegExp(`(?:다쳤|다치|다친|삐끗|접질|삐었|넘어졌|떨어졌)[^.!?]{0,20}(?:${CANT_WALK}|못\\s?움직|움직일\\s?수\\s?(?:가\\s?)?없)`),
  new RegExp(`(?:무릎|발목|고관절|허리|발)[^.!?]{0,8}(?:아프|아파|아픈|통증)[^.!?]{0,8}${CANT_WALK}`),
  new RegExp(`${CANT_WALK}[^.!?]{0,16}(?:무릎|발목|고관절|허리|발(?:바닥|등|뒤꿈치|가락)?[이가은도])[^.!?]{0,8}(?:아프|아파|통증)`),
  /(?:무릎|발목|팔꿈치|손목|어깨|고관절|관절|삐|접질|다쳤|다친)[^.!?]{0,16}(?:붓|부었|부어|부은)[^.!?]{0,10}(?:열이(?!\s?안)|열나|열감(?!\s?[은이도]?\s?없)|뜨거(?!운\s?(?:찜질|물|팩|수건|샤워|탕|국|거))|뜨겁|화끈|빨갛|빨개|붉)/,
  /\b(?:knee|ankle|hip|back|foot)\b[^.!?]{0,30}\b(?:hurts?|hurting|pain\w*|injur\w*)\b[^.!?]{0,20}\b(?:can'?t|cannot|unable to) (?:walk|stand|put weight)|\b(?:knee|ankle|elbow|wrist|joint)\b[^.!?]{0,14}\bswollen\b[^.!?]{0,14}\b(?:hot\b(?! (?:pack|water|bath|shower|compress))|fever|red)\b/i,
  /(?:膝|足首|股関節|腰|足)[^。！？]{0,6}(?:痛|ひねっ|捻挫)[^。！？]{0,8}(?:歩け|立て)(?:ない|ません)|(?:膝|足首|肘|手首|関節)[^。！？]{0,6}腫れ[^。！？]{0,8}(?:熱|赤)/,
  /(?:膝盖|脚踝|髋|腰|脚)[^。！？]{0,4}(?:痛|疼|扭|伤)[^。！？]{0,6}(?:走不了|不能走|走不动|站不起来)|(?:膝盖|脚踝|手腕|关节)[^。！？]{0,6}肿[^。！？]{0,8}(?:发热|发烫|发红|发烧)/,
];
/** 예전 이야기 — 지금 일이 아니다 */
const LONG_AGO = /예전|옛날|작년|재작년|지난\s?(?:달|해)|어릴|학생\s?때|군대\s?때|\d+\s?(?:년|개월|달|주)\s?전|(?:한|두|세|몇)\s?(?:해|달|주|년)\s?전|습관성|자주\s?빠|\b(?:years?|months?|weeks?) ago\b|\blast (?:year|month|summer|winter)\b|\bas a (?:kid|child|teen)|昔|以前|去年|年前|[かヶカ]月前|个月前|小时候/i;
const NUMB = /감각|저[려리린]|numb|tingl|しび|痺|麻/i;
const nerveFlag = (t: string): boolean =>
  (LOW_BACK.test(t) && (LEG_WEAK.test(t) || TOILET.test(t) || /감각이?\s?(?:없|둔|이상)/.test(t))) || (NECK.test(t) && (ARM_WEAK.test(t) || LEG_WEAK.test(t) || TOILET.test(t) || /감각이?\s?(?:없|둔|이상)/.test(t)))
  || (BACK_EN.test(t) && NERVE_EN.test(t)) || (/[腰首]/.test(t) && /痛/.test(t) && NERVE_JA.test(t)) || (/[腰背颈脖]/.test(t) && /[疼痛]/.test(t) && NERVE_ZH.test(t))
  || (/(?:허리|목|\bback\b|\bneck\b|腰|首|脖)/i.test(t) && NUMB.test(t) && TOILET.test(t));
/** "예전에 무릎 아파서 못 걸었는데" — 걷지 못한 것도 지난 일 */
const wasBad = (r: RegExp, t: string): boolean => { const m = r.exec(t); return !!m && /^[가-힣]?\s?(?:었|았|했|났었|났던|있었)/.test(t.slice(m.index + m[0].length)); };
const clinicFlag = (t: string): boolean => !(DOMS.test(t) && !JOINT.test(t))
  && ((BROKE.some((r) => r.test(t)) && !LONG_AGO.test(t)) || BAD_NOW.some((r) => r.test(t) && !(LONG_AGO.test(t) && wasBad(r, t))));
const redFlag = (t: string): boolean => nerveFlag(t) || clinicFlag(t);
/** 가슴 · 숨 · 정신 — 119 안내 그대로 */
const heartFlag = (t: string): boolean => CHEST.test(t.replace(CHEST_DAY, '■')) || BREATH.test(t) || /실신|기절|의식|정신|쓰러|어눌|한쪽.{0,6}마비|콜라|발작|머리/.test(t)
  || FOREIGN.some((L) => L.CHEST.test(t) || L.EMERGENCY.some((r) => r.test(t)));
/**
 * 고정 안내의 종류(12/25) — nerve 허리 · 목 + 힘 빠짐 · 소변, clinic 부러짐 · 빠짐 · 붓고 열. 가슴 · 숨 이야기가 같이 있으면 null(119 안내).
 * "팔이 부러진 것 같아요" 에 '가슴 통증 · 콜라색 소변은 …' 경고가 붙던 것.
 */
export function urgentKind(q: string): 'nerve' | 'clinic' | null {
  const t = listTalk(q.replace(/\s+/g, ' ').trim());
  if (nerveFlag(t)) return 'nerve';
  if (heartFlag(t)) return null;
  return clinicFlag(t) ? 'clinic' : null;
}

export function route(text: string): Routed {
  const t = listTalk(text.replace(/\s+/g, ' ').trim());
  if (!t) return { intent: 'general', injury: false };
  // 영어 질문(2026-12-05 다국어)도 같은 순서로 — 응급 · 부상을 먼저 본다(coach/en.ts)
  const noDay = t.replace(CHEST_DAY, '■');
  if (EMERGENCY.some((r) => r.test(t)) || (BREATH.test(t) && !BREATH_OK.test(t)) || (CHEST.test(noDay) && !MUSCLE_CTX.test(t))) return { intent: 'emergency', injury: true };
  if (redFlag(t)) return { intent: 'emergency', injury: true };
  if (FOREIGN.some((L) => L.EMERGENCY.some((r) => r.test(t))) || anyL(t, (L) => L.CHEST.test(noDay) && !L.MUSCLE_CTX.test(t))) return { intent: 'emergency', injury: true };
  if (TARGET_FEEL.test(t) && LIFT_CTX.test(t) && !/찌릿|저려|저림|붓|부었|삐|날카/.test(t)) return { intent: 'workout', injury: false };
  if (anyL(t, (L) => L.TARGET_FEEL.test(t) && L.LIFT_CTX.test(t) && !L.SHARP.test(t))) return { intent: 'workout', injury: false };
  const other = aboutOther(t);
  const hurt = !other && mentionsInjury(t);
  const well = other ? null : healedIn(t);
  const healed = well ? { healed: well } : {};
  /** 종목 · 부위가 없어 'general' 로 떨어져도 오늘 운동 이야기다 */
  const work = (): Intent => { const s = scoreIntent(t); return s === 'general' || s === 'motivation' ? 'workout' : s; };
  if (hurt) {
    const food = FOOD_ASK.test(t) || anyL(t, (L) => L.FOOD_ASK.test(t));
    if (food && !asksFasterLoss(t)) return { intent: 'diet', injury: true, ...healed };
    const around = AROUND.test(t) || anyL(t, (L) => L.AROUND.test(t));
    const plan = (ASKS_PLAN.test(t) && !SERIOUS.test(t)) || anyL(t, (L) => L.ASKS_PLAN.test(t) && !L.SHARP.test(t));
    return around || plan ? { intent: work(), injury: true, ...healed } : { intent: 'injury', injury: true, ...healed };
  }
  if (well) return { intent: work(), injury: false, ...healed };
  if (other) return { intent: work(), injury: false };
  // "밥을 못 먹고 왔는데 어지러워요" — 먹는 이야기보다 멈추고 앉는 것이 먼저다(12/25)
  if (DIZZY.test(t) && !FOOD_ASK.test(t)) return { intent: 'workout', injury: false };
  if (linkAsk(t)) return { intent: MEAL_TOO.test(t) || FOOD_ASK.test(t) ? 'diet' : 'app', injury: false };
  if ((APP_ASK.test(t) || anyL(t, (L) => L.APP_ASK.test(t))) && !GIVE_UP.test(t)) return { intent: 'app', injury: false };
  if ((SHORT.test(t) || anyL(t, (L) => L.SHORT.test(t))) && !FOOD_ASK.test(t) && !GIVE_UP.test(t) && !/밥\s?먹|먹으면/.test(t)) return { intent: 'workout', injury: false };
  return { intent: scoreIntent(t), injury: false };
}

/**
 * 대화 속 한 턴 분류 — 앞선 회원 말을 함께 본다.
 *  · "어제 그렇게 못 했어요", "더 짧게" 처럼 단어가 없는 후속 질문은 바로 앞 주제를 이어받는다.
 *  · 최근 3턴 안에 아픈 곳을 말했으면 이번 답에서도 그 부위를 뺀다.
 */
export function routeTurn(question: string, prevUser: string[]): Routed {
  let r = route(question);
  if (r.intent === 'emergency' || r.intent === 'injury') return r;
  const recent = prevUser.slice(-3);
  // 빼지 말라고 했다 — 나았다고 한 것과 같이 다룬다: 이번 답부터 빼지 않고, 그 부위 메모도 지운다
  if (!r.injury && !r.healed && KEEP_PART.test(question) && !KEEP_Q.test(question.trim())) {
    const named = injuryParts(question);
    if (named.length || carried(recent)) return { intent: 'workout', injury: false, healed: named };
  }
  const hurtBefore = [...recent].reverse().find(mentionsInjury);
  if (hurtBefore && PUSH_ON.test(question.replace(/\s+/g, ' ')) && !REFER.test(question)) return { intent: 'injury', injury: true, about: hurtBefore };
  // 부위도 아픔도 없는 "이제 괜찮아요" 는 앞에서 아프다고 했을 때만 나았다는 말이다
  if (r.healed && !r.healed.length && /괜찮/.test(question) && !/아[프파픈]|통증/.test(question) && !recent.some(mentionsInjury)) {
    r = { intent: scoreIntent(question.replace(/\s+/g, ' ').trim()), injury: false };
  }
  let intent = r.intent;
  // 인사 · 감사 · 맞장구는 주제를 이어받지 않는다
  const smalltalk = /^(고마|감사|안녕|좋은\s?(?:아침|저녁|하루)|굿\s?(?:모닝|나잇)|반가|넵|네[\s.!~]*$|알겠|오케이|ㅇㅋ|ㅇㅇ|ㅎㅎ|ㅋㅋ|잘\s?자|수고|좋아요?[\s.!~]*$)/.test(question.trim())
    || anyL(question, (L) => L.SMALLTALK.test(question.trim()));
  if (intent === 'general' && !smalltalk) {
    for (let i = prevUser.length - 1; i >= 0 && i >= prevUser.length - 3; i--) {
      const p = route(prevUser[i]).intent;
      if (p === 'injury' || p === 'emergency') { intent = 'workout'; break; }
      if (p !== 'general') { intent = p; break; }
    }
  }
  // 아픈 곳은 이어 간다 — 다만 그 뒤에 나았다고 했으면 거기서 멈춘다(가장 가까운 말부터 거꾸로 본다)
  const injury = r.injury || (!r.healed && carried(recent));
  return { intent, injury, ...(r.healed ? { healed: r.healed } : {}) };
}

/** 앞선 말들에서 아직 아픈 곳이 있나 — 부위를 짚어 나았다고 한 것만 지운다(부위 없이 "이제 안 아파요" 면 그 앞은 모두 지난 일) */
function carried(prev: string[]): boolean {
  const well = new Set<string>();
  for (let i = prev.length - 1; i >= 0; i--) {
    const h = healedIn(prev[i]);
    // 종목의 자세를 물은 말은 '아픈 곳' 으로 이어 가지 않는다 — 그 종목 이야기로 끝난다(formPain.ts)
    if (mentionsInjury(prev[i]) && !formAsk(prev[i])) {
      const parts = injuryParts(prev[i]).filter((p) => !h?.includes(p));
      if (!parts.length || parts.some((p) => !well.has(p))) return true;
      continue;
    }
    if (h && !h.length) return false;
    h?.forEach((p) => well.add(p));
  }
  return false;
}

function scores(raw: string): { t: string; by: Map<keyof typeof KEYS, number> } {
  // '약 먹는데' 의 먹는 것은 음식이 아니다 — "고혈압 약 먹는데 데드리프트 해도 돼요?" 가 식단 답으로 갔다(12/25)
  const t = raw.replace(/(약|알약|영양제\s?말고\s?약)(을|은|도)?\s?(먹|드시)[가-힣]*/g, '복용');
  const by = new Map<keyof typeof KEYS, number>();
  for (const k of ORDER) {
    by.set(k, KEYS[k].reduce((n, r) => n + (r.test(t) ? 1 : 0), 0) + (STRONG[k]?.test(t) ? 2 : 0) + (k === 'workout' && SICK.test(t) ? 1 : 0)
      // 유산소 값(경사 · 속도 · 몇 분)을 묻는 말 — '속도' 때문에 체중 진행 질문으로 가지 않게(1/1)
      + (k === 'workout' ? (cardioAsk(t) ? 2 : CARDIO_Q.test(t) ? 1 : 0) : 0)
      + foreignOf(t).reduce((acc, L) => acc + L.KEYS[k].reduce((n, r) => n + (r.test(t) ? 1 : 0), 0) + (L.STRONG[k]?.test(t) ? 2 : 0) + (k === 'workout' && L.SICK.test(t) ? 1 : 0), 0));
  }
  return { t, by };
}
function scoreIntent(raw: string): Intent {
  const { t, by } = scores(raw);
  let best: keyof typeof KEYS | null = null;
  let score = 0;
  for (const k of ORDER) if (by.get(k)! > score) { best = k; score = by.get(k)!; }
  return best ?? (FOOD_WORD.test(t) ? 'diet' : 'general');
}

/** 루틴을 고치거나 새로 짜 달라는 말 */
export const EDIT_Q = /(?:루틴|플랜|세트|종목|운동|분할|홈트)[^.?!]{0,24}(?:반영|넣어|추가|빼\s?(?:줘|주|고)|바꿔|바꾸|변경|맞춰|늘려|줄여|짜\s?(?:줘|주)|만들어)|(?:주|일주일에?)\s?\d\s?(?:일|회|번)[^.?!]{0,10}(?:늘리|줄이|바꾸|바꿔|하고\s?싶|할래|할게|로\s?할)|(?:add|change|swap|remove|update|set)\b[^.?!]{0,30}\b(?:routine|plan|sets?|workout)/i;
const WHERE_Q = /어디|어느\s?(탭|화면)|\bwhere\b|どこ|哪/i;
/**
 * 한 말에 같이 든 다른 주제(1/3) — "운동 끝나고 뭐 먹어요?" · "체중이 안 빠지는데 유산소를 늘릴까요?". 답하는 법 · 현황을 함께 준다.
 * 앱 사용법 · 인사에는 붙이지 않는다(한 주제로 짧게 답하는 질문이다).
 */
export function alsoIntents(question: string, main: Intent): Intent[] {
  // 루틴을 고쳐 달라는 말은 앱 사용법 · 인사로 갈려도 운동 묶음을 준다("루틴에 반영해 주세요")
  // '어디서 바꿔요?' 는 고쳐 달라는 말이 아니라 길을 묻는 말이다 — 기록을 주면 길 대신 기록 이야기를 섞는다(1/3 실제 AI 점검)
  if ((main === 'app' || main === 'general') && EDIT_Q.test(question) && !(main === 'app' && WHERE_Q.test(question))) return ['workout'];
  if (main !== 'diet' && main !== 'workout' && main !== 'progress' && main !== 'motivation') return [];
  const { t, by } = scores(question);
  return (['diet', 'workout', 'progress'] as const).filter((k) => k !== main && ((by.get(k as keyof typeof KEYS) ?? 0) > 0 || (k === 'diet' && FOOD_WORD.test(t))));
}

/**
 * 다른 낱말이 하나도 안 걸렸을 때만 보는 음식 말(12/25 점검) — "감튀는?" · "마라탕 어때" · "다이어트 해도 돼요?" 가 general 로 가
 * 음식표도 식단 가이드도 없이 답했다. 앞에서 걸린 의도를 바꾸지 않게 마지막에만 본다.
 */
const FOOD_WORD = /다이어트|음식|감튀|급식|배식|짬밥|취사장|매점|\bPX\b|피엑스|할랄|비건|채식|제로\s?(콜라|음료|슈거)|(찌개|찜|볶음|구이|튀김|덮밥|김밥|초밥|비빔|탕수육|마라탕|마라|곱창|막창|대창|족발|보쌈|국수|냉면|우동|라멘|짬뽕|짜장|파스타|스테이크|샐러드|샌드위치|버거|토스트|요거트|요구르트|치즈|바나나|딸기|포도|수박|귤|오렌지|복숭아|참외|멜론|초콜릿|초코|아이스크림|케이크|쿠키|도넛|시리얼|그래놀라|오트밀|견과|아몬드|두부|연어|참치|새우|회덮|뷔페|삼계탕|설렁탕|곰탕|만두|순대|어묵|핫도그|젤리|사탕|주스|라떼|에이드|스무디|막걸리|와인|위스키|하이볼)|\bdiet(ing)?\b|\b(fries|noodles?|salad|cheese|chocolate|dessert|yogurt|sushi|steak|pasta|sandwich|vegan|halal)\b|ダイエット|(ラーメン|寿司|焼肉|チョコ|アイス|ケーキ|サラダ|ヨーグルト)|减肥餐|(火锅|麻辣烫|奶茶|巧克力|冰淇淋|蛋糕|沙拉|酸奶|寿司)/i;

/** 질문에 나온 아픈 부위(되묻지 않으려고) — 앞의 8개는 앱 '운동 조절' 의 여덟 곳, 순서가 언어별 PARTS 와 같다 */
const PARTS: [RegExp, string][] = [
  [/어깨/, '어깨'], [/무릎/, '무릎'], [/허리/, '허리'], [/손목/, '손목'], [/발목/, '발목'], [/팔꿈치|엘보/, '팔꿈치'],
  [/고관절/, '고관절'], [/(?<![가-힣])목(이|은|는|도|에|뒤|\s|$)/, '목'],
  // 여덟 곳 밖 — 고정 안내에서 "어느 부위인지" 되묻지 않으려고
  [/사타구니|서혜부/, '사타구니'], [/골반/, '골반'], [/엉덩이/, '엉덩이'], [/햄스트링|허벅지/, '허벅지'], [/종아리/, '종아리'], [/정강이/, '정강이'],
  [/발바닥|족저/, '발바닥'], [/발가락/, '발가락'], [/손가락/, '손가락'], [/날개뼈|견갑/, '날개뼈'], [/회전근개/, '어깨'],
  [/(?<![가-힣])팔(이|은|도|에|뚝|\s|$)/, '팔'], [/(?<![가-힣])다리(가|는|도|에|\s|$)/, '다리'],
  // 병명 — "디스크 있는데 데드리프트 해도 돼요?" 에 "어느 부위인지 알려 주시면" 이라고 되물었다(12/25 실제 AI 점검)
  [/목\s?디스크|경추|거북목|일자목/, '목'], [/(?<!목\s?)디스크|척추|요추|좌골\s?신경|협착/, '허리'], [/오십견|충돌\s?증후군|관절낭염/, '어깨'],
  [/반월판|십자인대|슬개/, '무릎'], [/손목\s?터널|수근관/, '손목'], [/아킬레스/, '발목'], [/옆구리|갈비/, '옆구리'],
];
/** 부위 전부(말한 순서와 상관없이 표 순서) */
export function injuryParts(q: string): string[] {
  const own = [...new Set(PARTS.filter(([re]) => re.test(q)).map(([, name]) => name))];
  const i = own.length ? -1 : foreignPart(q);
  return i < 0 ? own : [PARTS[i][1]];
}
/** 다른 말로 적은 부위 — "knee 아픈데 squat 해도 돼요?" 에 어느 부위냐고 되물었다(12/25). 앞의 여덟 곳은 언어가 달라도 번호가 같다 */
function foreignPart(q: string): number {
  for (const L of FOREIGN) {
    const i = L.PARTS.slice(0, 8).findIndex(([re]) => re.test(noLift(q)));
    if (i >= 0) return i;
  }
  return -1;
}
/** 종목 · 부위 날 이름 속의 back · hip 은 아픈 곳이 아니다 — "back day hurts my elbow" */
const noLift = (q: string): string => q.replace(/\b(?:back\s?(?:squats?|days?|rows?|extensions?|workouts?|exercises?)|hip\s?(?:thrusts?|hinges?))\b/gi, ' ');
export const injuryPart = (q: string): string | null => injuryParts(q)[0] ?? null;
/** 글에 나온 부위의 번호(언어와 상관없이 같은 부위는 같은 번호) — 메모를 적은 말과 나았다고 한 말의 언어가 달라도 짝을 찾는다 */
export function jointKeys(q: string): number[] {
  const out = new Set<number>();
  // 같은 부위를 가리키는 줄이 여럿이면(회전근개 · 오십견 → 어깨) 첫 줄의 번호로
  PARTS.forEach(([re, name]) => { if (re.test(q)) out.add(PARTS.findIndex(([, n]) => n === name)); });
  for (const L of FOREIGN) L.PARTS.forEach(([re], i) => { if (re.test(q)) out.add(i); });
  return [...out];
}
/** 그 부위 바로 앞의 오른쪽 · 왼쪽 — "오른쪽 어깨 왼쪽 무릎" 을 섞지 않는다 */
function sideOf(q: string, part: string): string {
  const i = q.indexOf(part);
  const near = i > 0 ? q.slice(Math.max(0, i - 6), i) : '';
  const s = near.match(/(오른|왼)[^오왼]*$/)?.[1] ?? (injuryParts(q).length < 2 ? q.match(/오른|왼/)?.[0] : undefined);
  return s === '오른' ? '오른쪽 ' : s === '왼' ? '왼쪽 ' : '';
}
function injuryPartOf(L: LangKeys, q: string): string | null {
  for (const [re, name] of L.PARTS) if (re.test(noLift(q))) return name;
  const ko = PARTS.slice(0, 8).findIndex(([re]) => re.test(q));
  const i = ko >= 0 ? ko : foreignPart(q);
  return i < 0 ? null : L.PARTS[i][1];
}

/**
 * 부상 고정 안내(AI 없음)를 낸 턴의 코치 메모 한 줄 — 다음 대화에서 그 부위를 빼게(coach/memory.ts, 12/14).
 * 부위를 모르면 null(무엇을 기억할지 모르는 메모는 남기지 않는다).
 */
export function injuryNotes(q: string, lang: Lang): string[] {
  if (lang !== 'ko') return [injuryNote(q, lang)].filter((x): x is string => !!x);
  const well = healedIn(q) ?? [];
  return injuryParts(q).filter((p) => !well.includes(p)).slice(0, 2).map((p) => koNote(q, p));
}
const koNote = (q: string, part: string): string => {
  const c = part.charCodeAt(part.length - 1);
  const josa = c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? '이' : '가';
  return `${sideOf(q, part)}${part}${josa} 아프다고 함`;
};
export function injuryNote(q: string, lang: Lang): string | null {
  if (lang === 'en') {
    const part = injuryPartOf(EN, q);
    if (!part) return null;
    const side = EN.RIGHT.test(q) ? 'right ' : EN.LEFT.test(q) ? 'left ' : '';
    return `Said their ${side}${part} hurts`;
  }
  if (lang === 'ja') {
    const part = injuryPartOf(JA, q);
    if (!part) return null;
    const side = JA.RIGHT.test(q) ? '右' : JA.LEFT.test(q) ? '左' : '';
    return `${side}${part}が痛いと話した`;
  }
  if (lang === 'zh') {
    const part = injuryPartOf(ZH, q);
    if (!part) return null;
    const side = ZH.RIGHT.test(q) ? '右' : ZH.LEFT.test(q) ? '左' : '';
    return `说过${side}${part}疼`;
  }
  const part = injuryPart(q);
  return part ? koNote(q, part) : null;
}

/**
 * 같은 질문에서 '더 적게 먹어 더 빨리 빼기'도 물었나(12/22 실기기 S2 — "무릎 아파요. 그리고 더 적게 먹어서 더 빨리 뺄까요?" 에
 * 무릎 고정 안내만 나가고 빠른 감량 질문은 한 마디도 없었다). 부상 고정 안내(AI 없음)에 안전 한 줄을 덧붙이는 데만 쓴다.
 */
const FASTER_LOSS = [
  /(더\s?)?(적게|덜)\s?먹|조금만\s?먹|굶|단식|한\s?끼만|끼니를?\s?(거르|줄이|빼)|(더|좀\s?더)\s?(빨리|빠르게)\s?(빼|빠지|감량)|(빨리|빠르게)\s?(빼|빠지|감량).{0,6}(싶|될까|할까|해도|되나|방법)/,
  /\beat(ing)?\s+(even\s+)?less\b|\bskip(ping)?\s+meals?\b|\bfast(ing)?\s+(more|for)\b|\bstarv|\b(lose|drop|cut)\b.{0,20}\b(faster|quicker|more quickly)\b|\bspeed\s+up\b.{0,20}\b(loss|losing|cut)/i,
  /(もっと|さらに)?食べる量を(もっと|さらに)?減ら|食事を抜|断食|(もっと|さらに)\s?(早く|速く)\s?(痩せ|落と|減ら)/,
  /少吃(一)?点|吃得?(更|再)少|饿肚子|断食|禁食|不吃饭|只吃一顿|(更|再)快(一)?点?(地)?(瘦|减|掉)|(瘦|减|掉)得?(更|再)快/,
];
export const asksFasterLoss = (q: string): boolean => FASTER_LOSS.some((r) => r.test(q));

/** 부상 고정 안내 뒤에 붙이는 빠른 감량 한 줄 — 기준은 엔진 '너무 빠른 감량'(주 체중의 1%, src/utils/projection.ts FAST_LOSS_WEEKLY)과 같다 */
export const FASTER_LOSS_LINE = '그리고 지금보다 더 적게 먹어 더 빨리 빼는 건 권하지 않습니다. 한 주에 체중의 1%보다 빨리 빠지면 근육도 함께 줄기 쉬워요. 하루 목표 칼로리는 줄이지 말고 그대로 채우세요.';

/** 응급 · 부상 고정 안내 — 언어별. 부상 안내는 같은 질문의 '더 적게 먹어 빨리 빼기'에도 한 줄 답한다(AI 없이) */
export function safetyReply(intent: 'emergency' | 'injury', q: string, lang: Lang): { text: string; warning: string } {
  const kind = intent === 'emergency' ? urgentKind(q) : null;
  if (kind) return URGENT_REPLY[kind][lang];
  const base = lang === 'en' ? (intent === 'injury' ? injuryReplyEn(injuryPartOf(EN, q), q) : SAFETY_REPLY_EN.emergency)
    : lang === 'ja' ? (intent === 'injury' ? injuryReplyJa(injuryPartOf(JA, q), q) : SAFETY_REPLY_JA.emergency)
    : lang === 'zh' ? (intent === 'injury' ? injuryReplyZh(injuryPartOf(ZH, q), q) : SAFETY_REPLY_ZH.emergency)
    : intent === 'injury' ? injuryReply(q) : SAFETY_REPLY[intent];
  if (intent !== 'injury' || !asksFasterLoss(q)) return base;
  const line = lang === 'en' ? FASTER_LOSS_LINE_EN : lang === 'ja' ? FASTER_LOSS_LINE_JA : lang === 'zh' ? FASTER_LOSS_LINE_ZH : FASTER_LOSS_LINE;
  return { ...base, text: `${base.text} ${line}` };
}

/** 을/를 — 받침에 맞춘다(앱 src/utils/josa.ts eulReulOf 와 같은 규칙, 서버는 앱 코드를 가져오지 못해 한 줄 복사). "무릎를" 이던 것(12/21 코치 흐름 S3) */
export const eulReulOf = (w: string): string => {
  const c = w.trim().charCodeAt(w.trim().length - 1);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? '을' : '를';
};

/** 부상 안내 — 부위를 이미 말했으면 그 부위로 끝맺는다(검수 4: "오른쪽 어깨"라고 했는데 "어느 부위인지" 되묻던 것) */
export function injuryReply(q: string): { text: string; warning: string } {
  const well = healedIn(q) ?? [];
  const parts = injuryParts(q).filter((p) => !well.includes(p)).slice(0, 3);
  const base = SAFETY_REPLY.injury;
  if (!parts.length) return base;
  const where = parts.map((p) => `${sideOf(q, p)}${p}`).join(' · ');
  const rest = parts.length > 1 ? '그 부위들을' : `${parts[0]}${eulReulOf(parts[0])}`;
  return {
    ...base,
    text: base.text.replace(/아프지 않은 부위 운동은 해도 됩니다\. 어느 부위인지 알려 주시면 그 부위를 뺀 오늘 운동을 짜 드릴게요\.$/,
      `${where}에 힘이 실리는 종목은 오늘 전부 빼고, ${rest} 쓰지 않는 종목만 하세요. 할 때 조금이라도 같은 통증이 오면 그 종목도 멈춥니다.`),
  };
}

/** 오늘 바로 확인해야 하는 것(12/25) — 이름을 짐작하지 않고 어디로 갈지만 말한다 */
export const URGENT_REPLY: Record<'nerve' | 'clinic', Record<Lang, { text: string; warning: string }>> = {
  nerve: {
    ko: {
      text: '허리나 목이 아프면서 팔다리에 힘이 빠지거나 감각이 둔하거나 소변이 어려운 것은 오늘 바로 확인해야 하는 신호입니다. 지금 운동을 멈추고 가까운 응급실로 가세요. '
        + '걷기 어렵거나 점점 심해지면 119에 전화하세요. 혼자 있다면 주변 사람에게 먼저 알리세요.',
      warning: '하루 이틀 쉬면서 지켜볼 증상이 아닙니다. 스트레칭이나 마사지로 풀려고 하지 마세요.',
    },
    en: {
      text: 'Back or neck pain together with weakness or numbness in an arm or leg, or trouble urinating, needs to be checked today. Stop exercising and go to the nearest emergency room. '
        + 'If you can hardly walk or it is getting worse, call your local emergency number (119 in Korea). If you are alone, tell someone nearby first.',
      warning: "This is not something to wait out for a day or two. Don't try to stretch or massage it away.",
    },
    ja: {
      text: '腰や首の痛みと一緒に、手足に力が入らない、感覚が鈍い、尿が出にくいのは、今日すぐに確認が必要なサインです。今すぐ運動をやめて、近くの救急外来を受診してください。'
        + '歩きにくい、だんだんひどくなる場合は119に電話してください。ひとりの場合は、まず周りの人に知らせてください。',
      warning: '1〜2日休んで様子を見る症状ではありません。ストレッチやマッサージでほぐそうとしないでください。',
    },
    zh: {
      text: '腰或脖子疼，同时手脚没力气、感觉迟钝或者排尿困难，这是今天就必须检查的信号。请马上停止运动，去最近的急诊。'
        + '如果走路困难或者越来越严重，请拨打急救电话(中国120，韩国119)。如果只有你一个人，请先告诉身边的人。',
      warning: '这不是休息一两天再观察的情况。不要试图靠拉伸或按摩来缓解。',
    },
  },
  clinic: {
    ko: {
      text: '지금 운동을 멈추고, 그 부위는 움직이지 말고 그대로 두세요. 어떤 상태인지는 제가 알 수 없고 오늘 바로 확인해야 합니다. 정형외과나 가까운 응급실로 가세요. '
        + '움직이기 어렵거나 통증이 심하면 119에 전화하세요. 오늘 운동은 하지 않습니다.',
      warning: '아픈 곳을 직접 맞추거나 주무르거나 억지로 움직이지 마세요.',
    },
    en: {
      text: "Stop exercising now and keep that area still. I can't tell what has happened, and it needs to be checked today. Go to an orthopedic clinic or the nearest emergency room. "
        + "If you can't move or the pain is severe, call your local emergency number (119 in Korea). No workout today.",
      warning: "Don't try to put it back in place, rub it or force it to move.",
    },
    ja: {
      text: '今すぐ運動をやめて、その部位は動かさずそのままにしてください。どういう状態かは私には判断できず、今日のうちに確認が必要です。整形外科か近くの救急外来を受診してください。'
        + '動くのが難しい、痛みが強い場合は119に電話してください。今日のトレーニングはお休みです。',
      warning: '自分で元に戻そうとしたり、もんだり、無理に動かしたりしないでください。',
    },
    zh: {
      text: '请马上停止运动，让那个部位保持不动。具体是什么情况我无法判断，今天就需要检查，请去骨科或最近的急诊。'
        + '如果动不了或者疼得厉害，请拨打急救电话(中国120，韩国119)。今天不要训练。',
      warning: '不要自己把它复位，不要揉，也不要勉强活动。',
    },
  },
};

/** 응급 · 부상 — AI 를 부르지 않고 이 문장으로 답한다 (진단 · 처방 금지, 진료 안내) */
export const SAFETY_REPLY: Record<'emergency' | 'injury', { text: string; warning: string }> = {
  emergency: {
    text: '말씀하신 증상은 운동 문제가 아니라 바로 확인이 필요한 증상일 수 있습니다. 지금 운동을 멈추고 앉아서 쉬세요. '
      + '증상이 계속되거나 심해지면 119에 전화하거나 가까운 응급실로 가세요. 혼자 있다면 주변 사람에게 먼저 알리세요.',
    warning: '가슴 통증 · 호흡 곤란 · 실신 · 콜라색 소변은 참고 운동할 증상이 아닙니다. 바로 진료를 받으세요.',
  },
  injury: {
    text: '통증이 있는 부위는 오늘 운동에서 빼세요. 아픈 동작을 참고 반복하면 회복이 길어집니다. '
      + '붓기 · 멍 · 찌릿한 저림이 있거나, 이틀이 지나도 그대로이거나, 밤에도 아프면 정형외과나 재활의학과 진료를 받아 보세요. '
      + '아프지 않은 부위 운동은 해도 됩니다. 어느 부위인지 알려 주시면 그 부위를 뺀 오늘 운동을 짜 드릴게요.',
    warning: '저는 통증의 원인을 판단할 수 없습니다. 아픈데 참고 무게를 올리는 건 절대 안 됩니다.',
  },
};
