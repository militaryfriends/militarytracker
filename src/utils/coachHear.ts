/* i18n-skip-file */
/**
 * 코치에게 한 말 → 식단 탭에 적을 끼니(12/29 대표: "코치야 지금까지 내가 말한 식단들 식단탭에 반영해줘").
 * "점심에 김치찌개랑 밥 먹었어" 를 말한 그 자리에서 읽어 둔다. 넣는 것은 회원이 코치 창에서 눌렀을 때만이다(components/CoachAsk).
 *
 * AI 를 부르지 않고 기기 안에서만 본다. 틀린 제안은 없는 것보다 나쁘다. 그래서
 *  · '먹었다' 고 끝난 말만. 먹을까 · 먹을 거야 · 먹었어야 · 먹었으면 · 안 먹었다 · 먹었대는 아니다
 *  · 내 이야기만. 친구가 먹은 것은 아니고, 친구가 사 준 것은 내가 먹은 것이다
 *  · 날이 분명할 때만. 오늘과 어제. 요즘 · 맨날 · 지난주는 기록이 아니다
 *  · 음식 자리에 음식이 아닌 말이 하나라도 섞이면 그 끼니는 통째로 버린다
 *  · 먹고 탈이 났다는 말은 적을 일이 아니라 살필 일이다(coachCare 가 먼저 본다)
 * 순수 함수. Hermes 에서도 돌게 뒤돌아보기(lookbehind)는 쓰지 않는다.
 */
import { splitFoods } from './mealText';

export type Slot = '아침' | '점심' | '저녁' | '간식';
/** vague: 얼마나 먹었는지 알 수 없는 말('조금 · 몇 개 · 나눠') — 창에서 회원이 양을 고른다 */
export interface HeardFood { n: string; vague?: true }
/** said: 끼니를 회원이 말했다(아니면 지금 시각으로 짐작한 것) */
export interface HeardMeal { date: string; slot: Slot; said: boolean; foods: HeardFood[] }

const pad = (n: number) => String(n).padStart(2, '0');
/** 기기 날짜 YYYY-MM-DD — workoutService.localDate 와 같은 값 */
export const dayKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (at: Date, n: number): string => dayKey(new Date(at.getFullYear(), at.getMonth(), at.getDate() - n));
/** 시각의 끼니 — mealService.mealOfNow 와 같은 나눔 */
export const slotAt = (h: number): Slot => (h >= 5 && h < 11 ? '아침' : h >= 11 && h < 15 ? '점심' : h >= 17 && h < 21 ? '저녁' : '간식');

// ─── 한국어 ────────────────────────────────────────────────────────────────

/** 먹고 탈이 났다 · 일부러 많이 먹었다 — 적으라고 하지 않는다. 메시지 어디에 있든 */
const ILL = /배\s?(?:가|도|이)?\s?(?:너무\s?|좀\s?|계속\s?|살살\s?)?(?:아[파프픈팠]|뒤틀|부글)|배탈|(?:^|\s)체(?:했|한|하|할|기)|토(?:했|할|하고|나|해\s?버)|구토|설사|두드러기|알레르기|알러지|(?:입술|혀|목|얼굴|눈)[이가은도]?\s?(?:퉁퉁\s?)?(?:붓|부어|부었|부은|간지|가려)|가렵|가려워|숨\s?(?:이|쉬)|어지러|어지럽|식중독|상한|메스꺼|울렁|체해|응급|병원|폭식|속\s?(?:이|도)?\s?(?:너무\s?|좀\s?|계속\s?)?(?:안\s?좋|불편|쓰려|쓰리|더부룩|거북)|먹토|씹뱉|변기|토해/;
/** 같은 문장에 아프다는 말 */
const HURT = /아파|아프|아픈|아팠|통증|다쳤|저려|쑤셔/;
/** 기록이 아닌 때 — 버릇 · 옛날 · 앞날 */
const NOT_THEN = /그저께|그제(?!서)|엊그|그끄|지난|저번|며칠|[월화수목금토일]요일|주말|평일|예전|옛날|작년|크리스마스|성탄|추석|설날|명절|연휴|휴가\s?때|여행|생일|평소|매일|맨날|항상|보통|주로|가끔|자주|요즘|요새|원래|(?:^|\s)늘\s|매번|매주|내일|모레|이따|나중|다음\s?(?:주|번|날|끼)|있다가|언젠가|군대|어렸|한때|처음으로|\d+\s?(?:일|주|달|개월|년)\s?(?:전|동안|째|내내)|일주일|내내|줄곧/;
/** 묻는 말 · 정하지 못한 말 */
const UNSURE = /뭐|뭘|무엇|무슨|언제|얼마|어떤|아마|기억이?\s?안|이나\s|거나|아니면|또는|비슷한|같은\s?거/;
const PERSON = '(?:친구|동생|형|누나|언니|오빠|엄마|아빠|어머니|아버지|부모님|할머니|할아버지|남편|아내|와이프|신랑|여친|남친|여자친구|남자친구|아들|딸|애기|아기|아이|애|애들|조카|동료|선배|후배|팀장님?|부장님?|과장님?|사장님?|상사|선임|후임|룸메|룸메이트|강아지|고양이|걔|쟤|얘|그\\s?사람|다른\\s?사람|남들|다들|회원님?|트레이너|쌤|선생님|연예인)';
/** 남의 이야기 */
/** 음식을 먹었다는 말이 아닌 '먹었다' — 까먹었다 · 골을 먹었다 · 삼두에 먹었다 · 혈압약 먹었다 */
const NOT_ATE = /(?:^|[^개알봉지줌나귤밤\s])\s?까\s?먹|잊어\s?먹|(?:^|\s)(?:골|실점|주먹|펀치)(?:을|만|도)?\s[^.]*먹|(?:약|주사|벌점)(?:을|를|만|도)?\s?(?:[가-힣\d]{1,4}\s)?(?:먹|드셨)|(?:삼두|이두|가슴|등|어깨|엉덩이|하체|상체|복근|광배|허벅지|근육|자극|펌핑)(?:에|이|가|은|는)?\s?(?:제대로|잘|확|확실히|꽤)?\s?먹[었힌혔]/;
/** 남의 이야기로 듣는 사람 · 들은 말 · 꿈 */
const HEARSAY = /(?:유튜버|유튜브|연예인|선수|배우|모델|아이돌|인플루언서|트레이너|쌤|선생님|사람들)(?:들)?(?:이|가|은|는|도|께서|에서)(?=\s|$)|꿈(?:에서|에|속)|(?:었|았|했|셨)다(?:던데|던|더라|고\s?(?:하|들|그러|해)|는데\s?(?:진짜|사실|맞|왜))/;
export const OTHER_SAID = new RegExp(`(?:^|\\s)(?:우리\\s?|제\\s?|내\\s?)?${PERSON}(?:들)?(?:이|가|은|는|도|께서|네|만)(?=\\s|$)`);
/** 남이 준 것을 내가 먹었다 */
const GAVE = /(?:사|해|만들어|끓여|구워|싸|시켜|차려|보내|나눠|갖다|가져다|타|볶아|삶아|챙겨|부쳐)\s?(?:준|주신|주셔서|줘서|줬|다\s?준)|남긴|남겨|추천|만든|차린|표\s|(?:^|\s)(?:준|주신)\s/;
const ME = /(?:^|\s)(?:나|난|나는|나도|내가|저|전|저는|저도|제가|우리는|저희는)(?=\s|$)/;

/** 먹었다 — 끝맺음까지 본다. 여기 없는 끝(먹었나 · 먹었으면 · 먹었던 · 먹었대 · 먹었어야)은 먹은 말로 보지 않는다 */
const ATE = '(?:(?:처|챙겨|사|시켜|해|말아|비벼|볶아|구워)?먹(?:었었?|엇|어\\s?버렸)|드셨|마셨|마셧|마셨었|때웠|떼웠|해치웠|해결했|때렸|흡입했|클리어했|순삭했|뜯었|조졌)';
const END = '(?:어요?|어여|아요|습니다|슴다|음|네요?|소(?=$|[\\s.,!~])|는데요?|눈데|고요?|구요?|지만|지요?|죠|거든요?|답니다|다(?!고|는|면|가|\\s?(?:치|칠|는|고|면))|당|엉|으니까?|더니|어서(?!\\s?(?:그런|인지))|ㅇ|ㅓ)(?![가-힣]*(?:야|도\\s?(?:돼|되|괜)))';
const VERB = new RegExp([
  // 1: 먹지 않다 · 안 먹다 — 앞에 적힌 음식은 먹지 않은 것이다
  '((?:먹|마시)지(?:는|도|를)?\\s?(?:않|못|말|않았)[가-힣]*|(?:안|못|덜|안\\s?사)\\s?(?:먹|마[셨시])[가-힣]*|굶[가-힣]*|거르[가-힣]*|걸렀[가-힣]*|건너\\s?뛰[가-힣]*|건너\\s?뛰었[가-힣]*|패스[가-힣]*|스킵[가-힣]*|참[았고][가-힣]*|단식[가-힣]*)',
  // 2: 먹은 거 / 먹은 건
  '((?:먹은|마신)\\s?(?:거|것|건|게|걸|음식|메뉴|식단)(?:들)?(?:은|는|이|을|를|도|로)?)',
  // 3: 먹었다
  `(${ATE}${END}|(?:순삭|클리어|뚝딱)(?:함|했[가-힣]*|요)?(?=$|[\\s.,!~ㅋㅎㅠ])|먹어\\s?버림(?=$|[\\s.,!~ㅋㅎㅠ])|먹음(?=$|[\\s.,!~ㅋㅎㅠ])|마심(?=$|[\\s.,!~ㅋㅎㅠ])|먹었(?=$|[\\s.,!~]))`,
  // 4: 먹고(이어지는 말이 지난 일일 때만)
  '((?:먹|마시|때우)고(?:서|는|나서)?(?!\\s?(?:싶|파|있|잇|살)))',
  // 5: 그 밖의 '먹' — 앞에 적힌 음식을 알 수 없다(먹을까 · 먹으려고 · 먹었나)
  '((?:먹|마시|마실|마셔|드셨|때우)[가-힣]*)',
].join('|'), 'g');
/** 뒤에 지난 일이 이어진다 — '김밥 먹고 운동했어' */
const PAST_TAIL = /(?:먹음|마심)|[았었했갔왔됐났봤잤샀졌쳤렸꼈썼뛰셨][었]?(?:어|습|네|다(?!면|고)|음|는데|고|지|거든|으니|더니|구)|(?:함|옴|잠|감)(?=$|[\s.!~])|(?:했|갔|왔|잤)(?=$|[\s.!~])/;
const HOPE = /까요?(?=$|[\s?.!])|려고|싶|할게|갈게|할래|갈래|[으]?면\s|해야|예정|할\s?거/;

const SLOT_WORD: readonly [RegExp, Slot][] = [
  [/^(?:아점|브런치|점심|낮)/, '점심'], [/^아침/, '아침'], [/^저녁/, '저녁'], [/^(?:간식|야식|새벽|밤|후식|디저트|안주|술안주|새참)/, '간식'],
];
/** 끼니를 말한 자리 */
const SLOT = /(?:^|\s)((?:아침\s?겸\s?점심|점심\s?겸\s?저녁|아점|브런치|아침|점심|저녁|간식|야식|새벽|밤|낮|후식|디저트|술안주|안주|새참)(?:밥|식사|시간|때|참)?(?:\s?(?:전에|후에|먹기\s?전에|먹고\s?나서|대신에?|메뉴는|메뉴로))?(?:에는|에도|에만|에|엔|은|는|으로는|으론|으로|로는|로|도|만|까지)?\s*[:：,]?)(?=\s|$|[:：])/g;
const CLOCK = /(?:(오전|아침|새벽|낮|오후|점심|저녁|밤)\s?)?(\d{1,2})\s?시(?:\s?(?:반|\d{1,2}\s?분))?\s?(?:쯤|경|정도)?(?:에는|에|엔)?(?=\s|$)/g;

/** 음식이 아닌 말 — 붙어 있어도 떼어 낸다 */
const NOISE = new Set(('오늘 오늘은 오늘도 오늘의 방금 방금도 아까 아까는 지금 막 금방 좀전에 조금전에 이제 이제야 벌써 드디어 결국 일단 우선 그냥 걍 진짜 정말 너무 완전 엄청 되게 또 다시 역시 사실 솔직히 근데 그런데 그리고 그래서 그래도 그럼 아니 아 어 음 응 네 넵 예 와 ㅋㅋ ㅎㅎ ㅠㅠ 짱 '
  + '나 난 나는 나도 내가 저 전 저는 저도 제가 우리 저희 혼자 혼자서 같이 함께 다같이 코치 코치님 코치야 쌤 선생님 트레이너님 안녕 안녕하세요 '
  + '맛있게 맛나게 배부르게 배불리 든든하게 든든히 가볍게 간단히 간단하게 간단하게만 급하게 빨리 빠르게 후딱 천천히 늦게 일찍 늦은 이른 잘 다 싹 전부 모두 많이 잔뜩 실컷 배터지게 괜히 몰래 겨우 간신히 어쩔수없이 못참고 양심껏 '
  + '사 해 까 시켜 구워 끓여 비벼 챙겨 만들어 볶아 삶아 쪄 말아 데워 집어 주워 타 갈아 얻어 담아 찍어 싸 포장해 배달시켜 배달로 포장으로 뷔페에서 외식으로 배달 직접 간만에 오랜만에 처음 식사로 식사 끼니로 끼니 한끼로 한끼 메뉴로 메뉴는 밥으로 반찬으로 안주로 간식으로 후식으로 디저트로 야식으로 입가심으로 식단으로 식단대로 식단은 메뉴 식단 '
  + '위주로 정도 정도로 씩 만 도 총 합쳐서 이렇게 이정도 다음에 그다음에 그다음 그담에 마지막으로 먼저 추가로 더 하나만 아무튼 암튼 뭐').split(' ').filter((x) => x && x !== '뭐'));
/** 뒤에 오는 말이 이어지는 동사구 — 여기까지는 음식이 아니다('배고파서 · 퇴근하고 · 만나서') */
const CLAUSE_END = /(?:[가-힣](?:서|니까|는데|은데|ㄴ데|면서|느라|길래|자마자|지만|려다가?|려고|다가|더니|도록|거든|는지)|[가-힣]했고|[가-힣]갔고|(?:회식|모임|생일|주말|휴일|약속|잔치)이라)$/;
const DID = /^(?:운동|일|공부|퇴근|출근|산책|샤워|청소|회의|미팅|러닝|런닝|수영|등산|헬스|웨이트|유산소|하체|상체|가슴|스쿼트|수업|작업|야근|외출|기상|요가|필라테스|축구|농구|조깅|마무리|촬영|근무|훈련|설거지|씻|나오|들어오|끝나|끝내|일어나|자|쉬|놀|걷|뛰|마치|갔다\s?오|다녀오|참|고민|보|타|찍|듣|기다리|배고프)하?고(?:서|나서)?$/;
/** ○○하고 · 망고 — 붙은 말이 음식이면 이어 주는 말이다 */
const GO_FOOD = /^(?:망고|애플망고|당고|건망고)$/;
const PLACE = /(?:에서|에서도|에서는|께서|한테|에게|에게서|집에|회사에|에\s?가서)$/;
const WITH_PERSON = new RegExp(`^(?:우리|제|내)?${PERSON}(?:들)?(?:이랑|랑|하고|과|와|한테|덕분에|꺼|거)?$`);
/** 조사 떼기 — 이 낱말들은 통째로 음식 이름이다 */
const WHOLE = /(?:포도|아보카도|망고|타로|자두|카카오|브로콜리|사과|모과|한과|약과|유과|만과|파랑|만두|호두|두부|식혜|수정과|곶감|감자|오이|구이|볶이|냉이|팽이|말이|튀김|떡볶이|쥐포|육포|체리|오리|꼬리|미나리|도토리|젤리|파이|또띠아|케이크|스테이크|와플|쿠키|치즈|옥수수|고추|배추|상추|부추|만\s?주)$/;
const PARTICLE = /(?:으로만|로만|이랑은|까지만|까지도|이랑|으로|까지|정도는|정도만|정도|밖에|에다가?|이요|씩만|씩|을|를|은|는|도|만|요|랑|로|에)$/;
const VAGUE = /(?:^|\s)(?:조금|쪼금|쪼끔|쬐끔|좀|약간|살짝|많이|잔뜩|엄청|몇\s?(?:개|조각|입|숟갈|숟가락|점|젓가락|알|모금|잔|병|쪽|줄|캔|그릇|장)?|한두\s?[가-힣]+|두세\s?[가-힣]+|서너\s?[가-힣]+|두어\s?[가-힣]+|반쯤|반만|절반|절반만|맛만|대충|나눠|나눠서|남은|남긴|먹다|먹다남은|남겼|여러\s?(?:개|조각)|조각조각|이만큼|한입만|한입|한\s?입|한\s?숟갈|한\s?젓가락)(?=\s|$)/g;
/** 음식 이름이 될 수 없는 말. 하나라도 있으면 그 끼니는 다 알아듣지 못한 것이다 */
const NOT_FOOD = /^(?:밥|집밥|한식|양식|중식|일식|외식|배달음식|배달|간식|야식|아침|점심|저녁|식사|끼니|음식|요리|메뉴|식단|반찬|반찬들|국물|고기류|건강식|다이어트식|이거|그거|저거|이것|그것|거기|여기|이것저것|아무거나|간단한\s?거|뭔가|약|감기약|진통제|소염제|수면제|항생제|영양제|보충제|비타민|유산균|오메가3?|크레아틴|마그네슘|밀크씨슬|마음|맘|겁|욕|나이|더위|애|한방|충격|골|벌금|뇌물|귀|전부|모두|다|하나|둘|셋|두개|세개|1개|2개|양|칼로리|단백질|탄수화물|지방|kcal|칼|간|점|비율|세끼|두끼|한끼|삼시세끼|\d+끼|제대로|평범하게|비슷하게|똑같이|그대로|적당히|적게|마이|마니|많이|잔뜩|안|못)$/;
const BAD_TOKEN = /(?:했|었|았|겠|습니|네요|어요|아요|해요|인데|는데|니까|거든|때문|덕분|하는|있는|없는|이런|저런|그런|이거|그거|저거|그건|이건|다고|라고|냐고|려고|려는|지만|면서|동안|부터|마다|처럼|보다|대신|말고|빼고|제외|없이|별로|아직|아예|절대|kcal|칼로리|추천|어때|괜찮|가능|될까|할까|하기|하면|해서|이유|생각|느낌|기분|계획|목표|예정|문제|결과|상태|습관|체중|몸무게|운동|루틴|^세트|^[\d한두세네]\s?세트|스쿼트|벤치프레스|러닝|유산소)/;

const chars = /^[가-힣a-zA-Z0-9%./()&'’+\-·\s]+$/;

const UNIT = '(?:개|조각|잔|병|캔|컵|공기|그릇|인분|봉지|봉|줄|장|모|덩이|덩어리|알|판|팩|스쿱|마리|접시|쪽|숟갈|숟가락|스푼|사발|대접|토막|줌|피스|g|kg|ml|l|그램)';
const NUM = '(?:\\d+(?:[./]\\d+)?|반|한|두|세|네|다섯|여섯)';
/** 양만 적은 토막 — '소고기 · 두부 · 한우 · 대구탕' 은 양이 아니다 */
const COUNT = new RegExp(`^(?:\\d[\\d./]*(?:${UNIT}|개씩)?|(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|반)\\s?(?:${UNIT})?|하나|둘|셋|넷|큰|작은|거|것|곱빼기|보통|대|중|소|특|${UNIT})$`);
/** 양 뒤에 바로 다음 음식이 오면 거기서 나눈다: '햇반 하나 참치캔 하나 김' · '닭가슴살200g현미밥반공기' */
const tidyFoods = (x: string): string => x
  .replace(/닭찌찌?/g, '닭가슴살')
  .replace(/(단백질|프로틴)\s(?=쉐이크|셰이크|쉐잌|바(?:\s|$)|음료|빵|칩|푸딩|커피|우유|요거트)/g, '$1')
  .replace(new RegExp(`([가-힣])(${NUM}${UNIT})(?![가-힣]*\\s?${UNIT})`, 'g'), (a, b: string, c: string) => (/^\d|^반/.test(c) ? `${b} ${c}` : a))
  .replace(/\s(?:작은|큰|중간)\s?(?:거|것|걸로)(?=\s)/g, ' ')
  .replace(/(?:을|를|도)?\s(?:올려|얹어|넣어|곁들여|말아|비벼)서?(?=\s|$)/g, ',')
  .replace(/(?:을|를)?\s?시켜서(?=\s|$)/g, '')
  .replace(/([가-힣]{2,}(?:국|탕|찌개|라면|국밥))에(?=\s(?:밥|공기밥|계란|김치|만두|치즈)(?:\s|,|$))/g, '$1,')
  .replace(new RegExp(`(\\s${NUM}\\s?${UNIT}(?:이랑|랑|하고|에|을|를)?|\\d${UNIT}|\\s하나|\\s조금)\\s+(?=[가-힣]{2,}|김(?:\\s|$)|밥(?:\\s|$)|떡(?:\\s|$)|빵(?:\\s|$)|귤(?:\\s|$))(?!정도|조금|하나|반만)`, 'g'), '$1, ')
  .replace(new RegExp(`(\\d${UNIT})(?=[가-힣]{2,})(?!이랑|하고|정도|씩)`, 'g'), '$1, ');

/** '김치찌개랑 밥' 을 음식마다 — 조사로 이어진 것까지. 음식이 아닌 말이 섞였으면 null */
function foodsOf(region: string): HeardFood[] | null {
  // 앞의 사정은 버린다: '배고파서 라면' → 라면
  let toks = tidyFoods(region).replace(/[~ㅋㅎㅠㅜ^;"“”‘]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  let cut = -1;
  toks.forEach((x, i) => {
    const w = x.replace(/[,.]$/, '');
    if (GO_FOOD.test(w)) return;
    if (CLAUSE_END.test(w) || DID.test(w) || (PLACE.test(w) && !/에다가?$/.test(w)) || /^(?:끝나고|하고나서|나서|나니|나니까|후에|뒤에|전에|다음|길에|김에|채로)$/.test(w)) cut = i;
  });
  toks = toks.slice(cut + 1);
  // '엄마가 해준 된장찌개' — 준 사람은 뺀다
  const gave = toks.reduce((a, x, i) => (/^(?:사|해|만들어|끓여|구워|싸|시켜|차려|보내|나눠|갖다|가져다|타|볶아|삶아|챙겨|부쳐)?(?:준|주신)$/.test(x) ? i : a), -1);
  if (gave >= 0 && toks.slice(0, gave).some((x) => OTHER_SAID.test(x) || /(?:이|가|께서|에서)$/.test(x))) toks = toks.slice(gave + 1);
  // '김밥 말고 라면' — 뒤의 것만
  const not = toks.reduce((a, x, i) => (/^(?:말고|아니고|아니라|대신|대신에|빼고)$/.test(x) || /[가-힣](?:말고|대신|대신에)$/.test(x) ? i : a), -1);
  toks = toks.slice(not + 1);
  while (toks.length && (NOISE.has(toks[0].replace(/[,.]$/, '')) || WITH_PERSON.test(toks[0].replace(/[,.]$/, '')) || /^(?:오늘|방금|아까)/.test(toks[0]))) toks.shift();
  while (toks.length > 1 && NOISE.has(toks[toks.length - 1].replace(/[,.]$/, '')) && !/^(?:많이|잔뜩)/.test(toks[toks.length - 1])) toks.pop();
  if (!toks.length) return [];

  // 이어 주는 말에서 나눈다
  const cooked = toks.map((x, i) => {
    if (i === toks.length - 1 || WHOLE.test(x)) return x;
    // '오이랑' 은 오+이랑 이 아니라 오이+랑 이다
    const stem = [/^(.+)(?:이랑|에다가|에다|하고)$/, /^(.+)(?:랑|과|와|에)$/].map((re) => re.exec(x)?.[1]).find((k) => !!k && /[가-힣0-9)a-zA-Z]$/.test(k)
      && (k.length > 1 || /^(?:밥|국|빵|죽|떡|면|햄|귤|감|배|회|전|콩|김|묵|잼|꿀|찜|쌈|물|술|차)$/.test(k)));
    if (!stem || WITH_PERSON.test(stem)) return x;
    return `${stem},`;
  }).join(' ').replace(/\s(?:하고|이랑|랑|그리고|및|플러스|더하기)\s/g, ', ');
  const out: HeardFood[] = [];
  for (const raw of splitFoods(cooked)) {
    let vague = false;
    let n = ` ${raw} `.replace(VAGUE, () => { vague = true; return ' '; }).replace(VAGUE, () => { vague = true; return ' '; }).replace(/\s+/g, ' ').trim();
    let w = n.split(' ').filter(Boolean);
    while (w.length > 1 && NOISE.has(w[0])) w = w.slice(1);
    while (w.length > 1 && NOISE.has(w[w.length - 1])) w.pop();
    // 조사 — 이름과 양 어느 쪽에 붙어도('계란은 두 개를')
    w = w.map((x) => {
      if (WHOLE.test(x) || !/[가-힣]/.test(x)) return x;
      const cutOne = x.replace(PARTICLE, '');
      return cutOne.length >= 1 && (cutOne.length >= 2 || /[을를은는도만에]$/.test(x)) ? cutOne : x;
    });
    n = w.join(' ').trim();
    if (!n || NOISE.has(n)) { if (vague && !n) return null; continue; }
    const bare = n.replace(/\s/g, '');
    // 물은 적을 것이 없다
    if (/^(?:물|생수|얼음물|찬물|따뜻한물|미온수)(?:\d+(?:ml|l|리터|잔|컵)|한잔|한컵|두잔|두컵)?$/i.test(bare)) continue;
    if (!chars.test(n) || n.length > 24 || w.length > 5 || NOT_FOOD.test(bare) || NOT_FOOD.test(n) || w.some((x) => NOT_FOOD.test(x) && !/^(?:밥|다|안|양|간|점|하나|둘|셋|\d개|두개|세개|귀|골|고기류)$/.test(x)) || BAD_TOKEN.test(bare)) return null;
    // 양만 남은 토막
    if (w.every((x) => COUNT.test(x)) && bare.length <= 4) { if (out.length) { out[out.length - 1].n += ` ${n}`; continue; } return null; }
    if (!/[가-힣a-zA-Z]{1,}/.test(n)) return null;
    out.push({ n, ...(vague ? { vague: true as const } : {}) });
  }
  // "밥이랑" 처럼 다른 음식과 같이 적힌 밥은 쌀밥이다. 밥 하나만 적힌 것은 끼니를 먹었다는 말이다(위 NOT_FOOD)
  return out.slice(0, 12);
}

/** 밥 하나는 못 알아듣지만 여럿 가운데의 밥은 쌀밥이다 */
export function foodsIn(region: string): HeardFood[] | null {
  const marked = region.replace(/(^|[\s,])밥(?=(?:이랑|하고|과|에|도|은|을)?(?:[\s,]|$))/g, '$1공기밥');
  const list = foodsOf(marked);
  if (!list) return null;
  if (list.length === 1 && list[0].n === '공기밥') return null;
  return list.map((f) => ({ ...f, n: f.n.replace(/공기밥/g, '밥') }));
}

interface Mark { at: number; end: number; slot: Slot | null }
function marksOf(s: string): Mark[] {
  const out: Mark[] = [];
  for (const m of s.matchAll(SLOT)) {
    const w = m[1].replace(/\s/g, '');
    // '점심 겸 저녁' 은 늦은 점심이다. '저녁 먹기 전에' 는 간식이다
    const slot = /전에|후에|먹고나서/.test(w) ? '간식' : SLOT_WORD.find(([re]) => re.test(/^아침겸/.test(w) ? '점심' : w))![1];
    out.push({ at: m.index!, end: m.index! + m[0].length, slot });
  }
  for (const m of s.matchAll(CLOCK)) {
    let h = Number(m[2]);
    if (h > 24) continue;
    const half = m[1];
    if (/오후|저녁|밤/.test(half ?? '') && h < 12) h += 12;
    else if (/낮|점심/.test(half ?? '') && h < 6) h += 12;
    // '7시' 만으로는 아침인지 저녁인지 모른다 — 앞에 끼니를 말했으면 그것을, 아니면 말한 시각으로
    const sure = !!half || h > 12 || h === 12 || h === 11;
    out.push({ at: m.index!, end: m.index! + m[0].length, slot: sure ? slotAt(h % 24) : null });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** 사투리 · 늘여 쓴 끝말을 고른다: 묵었데이 · 먹었심더 · 먹었엉 · 먹고 나왔슈 */
export const plainKo = (x: string): string => x
  .replace(/묵(?=었|고|는다|음|어)/g, '먹').replace(/뺴/g, '빼')
  .replace(/([었았왔했])(?:심더|심니더|습니더|데이|당께요?|슈|시유|수다|엉|어잉|으요|쥬|지라|구먼유?|구만유?)(?![가-힣])/g, '$1어')
  .replace(/([었았왔했])다\s아이[가교](?![가-힣])/g, '$1어');
/** '뭐 먹었냐면 비빔밥이요' · '사과 먹었어 아까 간식으로' — 차례가 바뀐 말을 바로 놓는다. '김밥 먹었어 아 아니다 샌드위치 먹었어' 는 고친 뒤의 말만 */
const inOrder = (x: string): string => {
  let s = plainKo(x).replace(/^(?:[ㄱ-ㅎㅏ-ㅣ]{2,}[\s.,!~]+)+/, '').replace(/(?:\.{2,}|…)+/g, ' ').trim();
  // 한 마디씩 끊어 적었다: '점심. 국밥. 한 그릇. 먹음.'
  const bits = s.split(/\.\s+/);
  if (bits.length >= 3 && bits.every((b) => b.length <= 9)) s = bits.join(' ');
  const fix = /^.*(?:^|[\s.,])(?:아니다|아\s?아니|아냐|아니네|아니구나|취소)[\s.,!~]+(?=\S)/.exec(s);
  if (fix && /먹|마[셨심]/.test(fix[0])) s = s.slice(fix[0].length);
  s = s.replace(/^(.*?)(아침|점심|저녁|간식|야식)(?:에|은|으로)?\s?(?:뭐|뭘)\s?먹었냐면요?[\s,]+(.+?)(?:이)?(?:요|야|예요|에요|임|입니다)?[\s.!~ㅎㅋ]*$/, '$1$2에 $3 먹었어');
  s = s.replace(/어제\s?(?:먹다\s?|시킨\s?|시켜\s?먹고\s?|만든\s?|해\s?둔\s?|먹고\s?)?(?:남은|남긴)\s?(?:거\s)?/g, '');
  s = s.replace(/(?:이|가)?\s?(?:나와서|나왔길래|나오길래|있길래|있어서)\s?(?:그거|그걸|그것)\s?/g, ' ').replace(/\s사(?:서|가지고)\s(?=먹|마)/g, ' ');
  const back = /^(.*(?:먹|마[셨시]|때[웠우])[^.!?\n]*?)\s(?:오늘\s?)?(아침|점심|저녁|간식|야식)(?:에|으로|때|밥으로)?[\s.!~ㅎㅋㅠ]*$/.exec(s);
  if (back && !/아침|점심|저녁|간식|야식/.test(back[1])) s = `${back[2]}에 ${back[1]}`;
  return s;
};
/** '어제저녁' · 띄어쓰기 없이 붙여 쓴 끼니를 뗀다 */
const spaced = (x: string): string => {
  const s = x.replace(/((?:먹|마셨|마시)었?)다고\s?(?=(?:식단에\s?)?(?:적어|기록|저장|넣어|담아|추가))/g, '$1어 ').replace(/([줘요])\s그리고\s/g, '$1. ').replace(/(어제|오늘)(아침|점심|저녁|밤)/g, '$1 $2');
  return /\s/.test(x.trim()) ? s : s.replace(/^(방금|아까)(?=[가-힣]{4})/, '$1 ').replace(/(찌개|국|탕)에밥/g, '$1에 밥').replace(/^((?:어제|오늘)?\s?)(아침|점심|저녁|간식|야식)(으로는?|에는?|은|엔)?(?=[가-힣]{3})/, '$1$2$3 ');
};
const TAIL = /(?:이)?(?:요|야|예요|에요|입니다|임)?[\s.!~ㅎㅋㅠ]*$/;
interface Seen { day: 0 | 1 | null; slot: Slot | null; foods: HeardFood[]; now: boolean }

function koMeals(text: string): Seen[] {
  if (ILL.test(text)) return [];
  text = spaced(inOrder(text));
  const out: Seen[] = [];
  let slot: Slot | null = null;
  let day: 0 | 1 | null = null;
  for (const one of text.match(/(?:[^.!?。\n]|\.(?=\d))+[.!?。\n]*/g) ?? []) {
    const sentence = one.replace(/\s+/g, ' ').trim();
    if (!sentence || HURT.test(sentence) || NOT_THEN.test(sentence) || HEARSAY.test(sentence) || NOT_ATE.test(sentence)) continue;
    let from = 0;
    let other = false;
    VERB.lastIndex = 0;
    for (let m = VERB.exec(sentence); m; m = VERB.exec(sentence)) {
      const region = sentence.slice(from, m.index);
      const after = sentence.slice(m.index + m[0].length);
      from = m.index + m[0].length;
      const [, no, thing, ate, and] = m;
      if (ME.test(region)) other = false;
      if (OTHER_SAID.test(region) && !GAVE.test(region)) other = !ME.test(region.slice(region.search(OTHER_SAID) + 1));
      // 끼니 · 날은 먹지 않은 말에서도 이어받는다: '점심은 굶었고'
      const marks = marksOf(region);
      const yes = /어제|어젯밤|어저께/.test(region), tod = /오늘/.test(region);
      if (yes && tod) { slot = null; continue; }
      if (yes) day = 1; else if (tod) day = 0;
      const now = /방금|지금|막\s|금방|좀\s?전|조금\s?전/.test(region);
      if (now) { slot = null; day = 0; }
      const last = marks[marks.length - 1];
      let good = !!ate && !/^\s*\?/.test(after) && !/^\s?(?:나요|을까|냐)/.test(after);
      if (and) good = PAST_TAIL.test(after) && !HOPE.test(after.split(/[.!?]/)[0]);
      let body = region;
      if (thing) {
        // '점심에 김밥 먹은 거 기록해줘' 는 앞에, '오늘 먹은 거: 김밥, 라면' 은 뒤에 있다
        if (/^\s*(?:좀\s?)?(?:(?:식단|기록|탭|거기|오늘)[가-힣]*\s?){0,3}(?:기록|추가|넣|반영|적어|저장|담|올려|등록)/.test(after)) good = true;
        else if (/^\s*[:：]/.test(after) || /^\s*[^?]{2,60}(?:이야|야|이에요|예요|였어요?|이었어요?|입니다|임)\s*[.!~]?$/.test(after)) {
          body = `${region} ${after.replace(/^\s*[:：]/, '').replace(/(?:이야|야|이에요|예요|였어요?|이었어요?|입니다|임)?\s*[.!~]?$/, '')}`;
          good = true; from = sentence.length; VERB.lastIndex = sentence.length;
        }
      }
      // '김치볶음밥 해먹었어요 계란후라이도 올려서'
      const more = ate ? /^[\sㅎㅋㅠ~!]*([가-힣]{2,10})(?:도|이랑|랑)(?:\s?(?:올려|넣어|얹어|곁들여|같이|추가로|먹었|먹음)[가-힣]*)?\s*[.!~ㅎㅋㅠ]*$/.exec(after) : null;
      if (more) { body = `${body}, ${more[1]}`; from = sentence.length; VERB.lastIndex = sentence.length; }
      // '밥 먹었어 된장찌개랑 계란말이' — 앞에는 끼니만 있고 음식은 뒤에 이어 적었다
      else if (ate && /(?:^|\s)(?:밥|도시락)(?:을|은)?\s?$/.test(body) && /(?:이랑|랑|하고|,|에)\s?[가-힣]/.test(after) && !/[?]|먹|마[시셨]|[가-힣](?:어|요|다|음|까|서|고)(?:\s|[.!~]|$)/.test(after.replace(/[ㅎㅋㅠ]/g, '').replace(/(?:하고)/g, ',').replace(TAIL, ''))) {
        body = `${body.replace(/(?:[가-힣]+\s?싸\s?준\s)?(?:밥|도시락)(?:을|은)?\s?$/, '')} ${after.replace(TAIL, '')}`; from = sentence.length; VERB.lastIndex = sentence.length;
      }
      if (!good || no || other || UNSURE.test(body) || /(?:안|못|덜)\s?$/.test(body)) {
        if (last) slot = last.slot ?? slot;
        continue;
      }
      // 끼니마다 나눈다: '아침은 계란 두 개, 점심은 제육덮밥 먹었어'
      const spots = marksOf(body);
      const parts = [{ slot, txt: body.slice(0, spots[0]?.at ?? body.length) }, ...spots.map((k, i) => ({ slot: k.slot ?? slot, txt: body.slice(k.end, spots[i + 1]?.at ?? body.length) }))];
      const got: Seen[] = [];
      let bad = false;
      parts.forEach((p) => {
        const txt = p.txt.replace(/어제|어젯밤에?|어저께/g, ' ').replace(/오늘(?:은|도|의)?/g, ' ').replace(/^[\s,:：]+|[\s,]+$/g, '');
        if (!txt) return;
        if (/굶|안\s?먹|못\s?먹|거르|걸렀|패스|스킵/.test(txt)) return;
        const foods = foodsIn(txt);
        if (!foods) { bad = true; return; }
        if (foods.length) got.push({ day, slot: p.slot, foods, now });
      });
      if (last) slot = last.slot ?? slot;
      if (!bad) out.push(...got);
    }
  }
  return out;
}

/** 동사 없이 적은 줄 — '점심: 김치찌개, 밥 1공기'. 끼니 뒤에 쌍점을 찍었거나, 기록해 달라고 한 말에서만 */
const LOG_ASK = /\s*(?:을|를|도)?\s*(?:식단(?:\s?탭)?에\s?|식단\s?기록에\s?|기록에\s?)?(?:기록|저장|등록)(?:\s?좀)?(?:\s?해)?\s?(?:줘|주세요|줄래|주라|달라)[요]?\s*[.!~]?$|\s*(?:을|를|도)?\s*(?:식단(?:\s?탭)?|식단\s?기록|기록)에\s?(?:좀\s?)?(?:적어|추가해|넣어|담아|올려)\s?(?:줘|주세요|줄래)[요]?\s*[.!~]?$/;
function koList(text: string): Seen[] {
  // '오늘 먹은 거 적을게 아침 오트밀 점심 쌀국수'
  const lead = /^\s*(?:코치[님야]?[\s,]*)?(오늘|어제)?\s?먹은\s?(?:거|것)(?:들)?\s?(?:적을게요?|말할게요?|말해\s?줄게요?|알려\s?줄게요?|보고(?:할게요?)?|정리)?[\s:,.]+(?=아침|점심|저녁|간식)/.exec(text);
  if (lead) text = `${lead[1] ?? '오늘'} ${text.slice(lead[0].length)} 기록해줘`;
  if (ILL.test(text) || HURT.test(text) || NOT_THEN.test(text) || /[?]|먹|마[시셨심]|추천|짜\s?줘|만들어/.test(text)) return [];
  text = spaced(text).replace(/[ㅎㅋㅠㅜ!~]+/g, ' ').trim().replace(/\s(?:뚝딱|클리어|순삭|완료|끝)\s?(?:함|요|했[가-힣]{1,3})?[.\s]*$/, '');
  const ask = LOG_ASK.test(text);
  const body = text.replace(LOG_ASK, '').replace(/\n/g, ' / ');
  const day: 0 | 1 | null = /어제/.test(body) ? (/오늘/.test(body) ? null : 1) : 0;
  if (day === null) return [];
  const s = body.replace(/어제(?:는|의)?|오늘(?:은|의)?/g, ' ');
  const marks = marksOf(s);
  // '아침 바나나 두 개, 그릭요거트 한 컵' — 끼니로 시작하고 양까지 적었으면 먹은 것을 적은 줄이다
  const told = !!marks.length && !s.slice(0, marks[0].at).trim() && new RegExp(`(?:\\s|\\d)${NUM.replace('\\d+', '\\d*')}\\s?${UNIT}(?=$|[\\s,/가-힣])`).test(s)
    && !/(?:[았었했겠쌌샀왔갔됐]어?|요|까|게|네|래|니다|예정|계획|준비|도전|가자|하자|좋|맞|충분|부족)(?=$|[\s.,])/.test(s);
  if (!marks.length || (!ask && !told && !marks.every((m) => /[:：]\s*$/.test(s.slice(m.at, m.end)) || /^\s*[:：]/.test(s.slice(m.end))))) return [];
  if (foodsIn(s.slice(0, marks[0].at).replace(/[/,]/g, ' '))?.length) return [];
  const out: Seen[] = [];
  for (let i = 0; i < marks.length; i++) {
    const foods = foodsIn(s.slice(marks[i].end, marks[i + 1]?.at ?? s.length).replace(/^\s*[:：]/, '').replace(/\s\/\s/g, ', ').replace(/[\s,/]+$/, ''));
    if (!foods) return [];
    if (foods.length) out.push({ day, slot: marks[i].slot, foods, now: false });
  }
  return out;
}

// ─── 영어 · 일본어 · 중국어 — 끼니를 말한 짧은 꼴만 ─────────────────────────

const clean = (x: string) => x.replace(/^(?:a|an|the|some|my|of)\s+/i, '').replace(/^\s+|[\s.!。！]+$/g, '');
const many = (x: string): HeardFood[] | null => {
  const list = x.split(/\s*(?:,|&|\+|、|，|と|和|跟|\band\b|\bwith\b)\s*/i).map(clean).filter(Boolean);
  if (!list.length || list.some((n) => n.length > 32 || n.split(' ').length > 5 || /\?|\b(?:nothing|something|anything|lunch|dinner|breakfast|workout|headache|cold|to|time|it|that|this|them|same|food|meal|friend)\b|何も|なに|什么|没|吗/i.test(n) || (list.length === 1 && /ご飯$|饭$/.test(n) && n.length < 4 && !/米饭/.test(n)))) return null;
  return list.slice(0, 12).map((n) => (/\b(?:some|few|bit|little|lots?)\b|少し|ちょっと|一点/i.test(n) ? { n: n.replace(/\b(?:a )?(?:bit|little|few|lots?) (?:of )?|\bsome\b|少し|ちょっと|一点/gi, '').trim(), vague: true as const } : { n }));
};
const EN_SLOT: Record<string, Slot> = { breakfast: '아침', brunch: '점심', lunch: '점심', dinner: '저녁', supper: '저녁', snack: '간식' };
const CJK_SLOT: readonly [RegExp, Slot][] = [[/朝|早/, '아침'], [/昼|中午|午/, '점심'], [/夕|晩|晚|夜ご飯|夜は/, '저녁'], [/夜食|おやつ|间食|零食|宵夜|夜宵/, '간식']];
function abroad(text: string): Seen[] {
  const t = text.replace(/\s+/g, ' ').trim();
  if (/\b(?:sick|allerg\w*|hives|vomit\w*|threw up|stomach|nause\w*|binge\w*|usually|always|often|every|last (?:week|month|year)|used to|would|should|could|if|never|didn'?t|haven'?t|days? ago|weeks? ago|tomorrow|friend|wife|husband|brother|sister|mom|dad|kids?|he|she|they|guess|think)\b|お腹|吐|アレルギー|いつも|毎日|先週|明日|友達|彼|食べたい|食べたら|食べよう|拉肚子|过敏|吐了|每天|经常|平时|明天|朋友|想吃|要吃|没吃|上周/i.test(t)) return [];
  const day: 0 | 1 = /\byesterday\b|\blast night\b|昨日|きのう|昨天/i.test(t) ? 1 : 0;
  const out: Seen[] = [];
  const s = t.replace(/\b(?:yesterday|today|just|also|already)\b,?|昨日の?|今日の?|きのうの?|昨天|今天|刚才|刚刚|刚/gi, ' ').replace(/\s+/g, ' ').trim();
  const push = (slot: Slot | null, foods: string) => { const f = many(foods); if (f) out.push({ day, slot, foods: f, now: false }); };
  for (const one of s.split(/[.!。！\n]|\bthen\b|;/)) {
    if (/\?|？|吗|か$/.test(one)) continue;
    const a = /^(?:hey coach,? ?|coach,? ?|so |and |ok |i |we |i've |i have )*(?:ate|had|eaten|drank|have eaten)\s+(.+?)\s+(?:for|as)\s+(?:a |an |my )?(breakfast|brunch|lunch|dinner|supper|snack)\b/i.exec(one.trim());
    // 'I had oatmeal for breakfast, a burger for lunch and pasta for dinner' — 한 문장에 끼니가 여럿이면 끼니마다 나눈다(아침만 담겼다, 12/31)
    const each = a ? [...one.replace(/^.*?\b(?:ate|had|eaten|drank)\s+/i, '').matchAll(/(?:^|,|\band\b)?\s*(.+?)\s+(?:for|as)\s+(?:a |an |my )?(breakfast|brunch|lunch|dinner|supper|snack)\b\s*(?:,|and\b)*/gi)] : [];
    if (each.length > 1) { for (const m of each) push(EN_SLOT[m[2].toLowerCase()], m[1]); continue; }
    if (a) { push(EN_SLOT[a[2].toLowerCase()], a[1]); continue; }
    const b = /\bfor (?:a |my )?(breakfast|brunch|lunch|dinner|supper|snack),? i (?:ate|had|drank)\s+(.+)$/i.exec(one);
    if (b) { push(EN_SLOT[b[1].toLowerCase()], b[2]); continue; }
    const c = /^(?:hey coach,? ?|coach,? ?)*i (?:ate|drank)\s+(.+)$/i.exec(one.trim());
    if (c && !/\b(?:for|at|after|before|too|so|because|while|when)\b/i.test(c[1])) { push(null, c[1]); continue; }
    const j = /(朝|昼|夕|夜|晩)(?:ご飯|ごはん|食|飯)?(?:に|は|で|、)+(.+?)(?:を|も)?(?:食べ(?:た|ました)|飲(?:んだ|みました))(?!い|ら|か)/.exec(one);
    if (j) { push(j[1] === '夜' ? '저녁' : CJK_SLOT.find(([re]) => re.test(j[1]))![1], j[2]); continue; }
    const z = /(早餐|早饭|早上|中午|午餐|午饭|晚餐|晚饭|晚上|零食|宵夜|夜宵)(?:我)?(?:吃|喝)(?:了|的是|的)(.+)$/.exec(one);
    if (z) push(CJK_SLOT.find(([re]) => re.test(z[1]))![1], z[2].replace(/(?:一|两|二|三|四|\d+)(?:碗|个|份|杯|盘|片|根|块|只)/g, ''));
  }
  return out;
}

// ─── 날과 끼니 ─────────────────────────────────────────────────────────────

/** 그 끼니를 이미 먹었을 수 있는 시각 — 아침 9시에 "저녁에 치킨 먹었어" 는 어제 저녁인지 알 수 없다 */
const EARLIEST: Record<Slot, number> = { 아침: 4, 점심: 10, 저녁: 15, 간식: 0 };

/**
 * 이 말에서 적을 끼니들. at = 말한 시각(자정을 넘겨 눌러도 말한 날로 간다).
 * 새벽 0~4시에 한 말은 잠들기 전 이야기라 끼니를 말했으면 어제로 본다. 그때의 '어제' 는 어느 날인지 알 수 없어 버린다.
 */
/** 먹고 나서 숨 · 목 · 피부가 이상하다 — 어느 말이든 담자고 하지 않는다(12/29 검수: "새우 먹었는데 목이 조여요" 아래에 [식단에 담기]) */
const ALARM = new RegExp([
  '목[이가은도]?\\s?(?:너무\\s?|좀\\s?|막\\s?|계속\\s?|자꾸\\s?)?(?:조[여이]|막[혀히힌]|답답|잠[겨기]|따끔|칼칼)',
  '(?:온\\s?몸|몸|피부|얼굴|목|팔|다리|입\\s?안|입술|입|혀)[이가은도에]?\\s?(?:너무\\s?|막\\s?|좀\\s?|다\\s?|자꾸\\s?|계속\\s?)?(?:빨[개갛]|벌[개겋]|간지|근질|화끈|저[려리]|따끔|부[어었은])',
  '(?:뭔가|속|몸|배|기분|컨디션)[이도은]?\\s?(?:좀\\s?|너무\\s?|계속\\s?)?(?:이상|안\\s?좋)',
  '발진|호흡|식은땀|기절|쓰러[질졌져]|심장[이도]?\\s?(?:막\\s?|너무\\s?)?(?:두근|빨|뛰|벌렁)|가슴[이도]?\\s?(?:너무\\s?|좀\\s?)?(?:답답|조[여이]|두근)',
  "\\b(?:throat|tongue|lips?|face|chest|skin)\\b[^.]{0,24}\\b(?:clos\\w*|tight\\w*|swell\\w*|swoll\\w*|itch\\w*|numb|tingl\\w*|burn\\w*)|\\b(?:hives?|rash|itchy|itching|dizzy|faint\\w*)\\b|(?:can'?t|hard to|trouble|short of) (?:breathe?|breathing)",
  '(?:喉|のど|ノド|舌|唇|顔|胸)[がはも]?[^。]{0,6}(?:締|詰|腫|はれ|かゆ|痒|しび|狭|苦し)|息(?:が|苦)|蕁麻疹|じんましん|発疹|かゆ|めまい',
  '(?:喉咙|嗓子|舌头|嘴唇|脸|胸口?)[^。]{0,6}(?:紧|肿|痒|麻|堵|闷)|呼吸|喘不|疹|痒|头晕',
].join('|'), 'i');
/** 먹었다는 말 뒤에 몸 이야기가 나온다 — 낱말을 다 셀 수 없어 '몸의 어디가' 만 보고 멈춘다. 배부르다 · 속이 든든하다는 괜찮다 */
const ATE_WORD = /먹|마[셨시]|때[웠움]|뜯|드[셨심]|\b(?:ate|had|eat(?:en|ing)?|drank)\b|食べ|飲ん|吃|喝/i;
const THEN_BODY = new RegExp([
  '(?:목(?:구멍|소리)?|혀|입술|입\\s?안|입\\s?속|피부|얼굴|눈|배|속|위|위장|심장|머리|몸|손|손발|발|팔|침)(?:이|가|은|도|에)(?!\\s*(?:(?:너무|진짜|아직|좀|완전|엄청|확|많이|아주)\\s*)*(?:풀[리려린]|풀림|안\\s?고|부[르른]|불[러렀]|고[프파픈팠]|든든|빵빵|차서|말라|마르|나빠|나쁘|없|돌[아았]))',
  '열\\s?(?:이\\s?)?(?:나|\\d)|삼[키킬켜]|숨|찌르|찔러|따[갑가끔]|쏟|(?:대|소|혈)?변(?:이|에|을)\\s|(?:^|\\s)피\\s?(?:가|를|도|섞|나|토)|(?:가슴|명치)에\\s?걸|혓바닥|갈비뼈|옆구리|식은땀|쥐어짜',
  "\\bmy (?:throat|tongue|lips?|mouth|face|skin|chest|stomach|belly|tummy|gut|head|heart|eyes?|hands?|whole body)\\b",
  '(?:喉|のど|舌|唇|口の中|顔|肌|お腹|おなか|胃|頭|体|心臓)[がはも](?!いっぱい|すい|空い)',
  '[，,。\\s][^，。]{0,6}(?:喉咙|嗓子|舌头|嘴唇|嘴巴|脸|皮肤|肚子|胃|身上|全身|心跳)(?!饱)',
].join('|'), 'i');
/** 섭식 이야기 — 적으라고 하지 않는다 */
const BINGE = /뱉|살\s?(?:찌|찔)[는까]?\s?(?:게|것|거|까)?[^.!?]{0,4}(?:무서|두려|겁)|(?:이틀|사흘|나흘|며칠|\d+일)\s?만에|게워|게우|죄책감|일부러\s?(?:안|굶)|참다\s?참다|폭식|한심[하해한]|의지[가도]?\s?(?:왜|없|약)|먹으면서도?\s?울|(?:터진|터졌)\s?(?:건|거|어|네)|굶는\s?중|굶고\s?있|벌\s?(?:주|받)|변비약|이뇨제|설사약|관장|(?:멈출|멈추|참을|자제|통제|조절)[^.!?]{0,8}(?:없|못|안\s?[됐돼되])|\b(?:puk\w*|bing\w*|purg\w*|laxatives?|starv\w*|threw (?:it )?(?:all )?up|throwing up|vomit\w*|guilt\w*|couldn'?t stop)\b|下剤|吐い|吐き|過食|止まらな|泻药|催吐|吐了|暴食|停不下来/i;
export function hearMeals(text: string, at: number): HeardMeal[] {
  // 빈칸 · 줄바꿈이 길게 이어진 글은 줄여서 본다 — 정규식이 오래 돌지 않게
  const raw = text.slice(0, 4000).normalize('NFC').replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim().slice(0, 600);
  const ate = ATE_WORD.exec(raw);
  if (ALARM.test(raw) || BINGE.test(raw) || (ate && THEN_BODY.test(raw.slice(ate.index + 1)))) return [];
  const ko = /[가-힣]/.test(raw);
  const seen = ko ? [...koMeals(raw), ...koList(raw)] : abroad(raw);
  const d = new Date(at);
  const h = d.getHours();
  const out: HeardMeal[] = [];
  for (const x of seen) {
    let ago = x.day ?? 0;
    const slot = x.slot ?? slotAt(h);
    if (h < 4) {
      if (x.day === 1) continue;
      ago = x.slot && x.slot !== '간식' && !x.now ? 1 : 0;
    } else if (!ago && x.slot && h < EARLIEST[slot]) continue;
    // 어제 이야기는 끼니를 말했을 때만 — 어느 끼니인지 지금 시각으로 짐작할 수 없다
    if (ago && !x.slot) continue;
    const date = daysAgo(d, ago);
    const had = out.find((m) => m.date === date && m.slot === slot);
    if (had) had.foods = joinFoods(had.foods, x.foods);
    else out.push({ date, slot, said: !!x.slot, foods: joinFoods([], x.foods) });
  }
  return out.filter((m) => m.foods.length);
}

/** 같은 음식인가 — 띄어쓰기 · 양은 보지 않는다('계란 두 개' = '계란') */
export const foodKey = (n: string): string =>
  n.normalize('NFC').toLowerCase().replace(/\([^)]*\)/g, '').replace(/(?:^|\s)?(?:\d+(?:[./]\d+)?|한|두|세|네|다섯|여섯|반|하나|둘|셋)\s?(?:개|공기|그릇|인분|잔|컵|줄|조각|장|봉지?|캔|병|팩|알|쪽|판|마리|스푼|숟갈|모|덩이|스쿱|g|ml|kg|l|그램)?(?=\s|$)/gi, ' ').replace(/\s+/g, '') || n.replace(/\s+/g, '');
export function joinFoods(a: readonly HeardFood[], b: readonly HeardFood[]): HeardFood[] {
  const out = [...a];
  for (const f of b) if (!out.some((x) => foodKey(x.n) === foodKey(f.n))) out.push(f);
  return out.slice(0, 12);
}

/** '김치찌개 아니고 된장찌개' · '라면은 안 먹었어' — 앞서 말한 음식을 거둔다. to 가 있으면 그것으로 바꾼다 */
export function hearFix(text: string, foods: readonly string[]): { out: string; to?: string } | null {
  const t = text.normalize('NFC').replace(/\s+/g, ' ').slice(0, 300);
  for (const n of [...foods].sort((a, b) => b.length - a.length)) {
    const name = n.replace(/\s?(?:\d|한|두|세|반)\s?[가-힣]*$/, '').trim() || n;
    const at = t.indexOf(name);
    if (at < 0) continue;
    const tail = t.slice(at + name.length);
    const m = /^(?:이|가|은|는)?\s?(?:말고|아니고|아니라|아니었고)\s+(.+?)(?:을|를)?(?:\s?(?:먹었[가-힣]*|였어[요]?|이었어[요]?|이야|야|예요|이에요|입니다|로\s?(?:바꿔|고쳐)[가-힣\s]*))\s*[.!~]?$/.exec(tail);
    if (m) { const to = foodsIn(m[1]); if (to?.length === 1) return { out: n, to: to[0].n }; }
    if (/^(?:이|가|은|는|도)?\s?(?:안\s?먹었|먹은\s?거\s?아니|취소|빼\s?줘|빼\s?주세요|잘못\s?(?:말|적))/.test(tail)) return { out: n };
  }
  return null;
}
