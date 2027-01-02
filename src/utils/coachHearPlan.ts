/* i18n-skip-file */
/**
 * 코치에게 한 말 → 루틴 · 체중 · 못 먹는 음식 · 가진 기구(12/29). 식단은 utils/coachHear.ts.
 * "벤치프레스랑 푸시업 오늘 루틴에 추가해줘" · "오늘 재 보니 72.4kg" · "나 새우 못 먹어" · "집에 덤벨 있어".
 * AI 를 부르지 않는다. 말한 줄 전체를 알아들었을 때만 돌려준다. 하나라도 모르는 말이 섞이면 null — 그 말은 예전처럼 코치 AI 가 답한다.
 * 넣는 것은 회원이 코치 창에서 눌렀을 때만이다. 순수 함수. 뒤돌아보기(lookbehind)는 쓰지 않는다.
 */
import { canDo, type Kit } from '../data/equipment';
import { exById, type Part, type Place } from '../data/exercises';
import { hurtsWhere, type Joint } from '../data/joints';
import type { Plan } from '../types';
import { avoidOf } from './myPlan';
import { readEx } from './coachEx';
import { foodsIn, OTHER_SAID, plainKo } from './coachHear';
import { hasSimilar } from './planAddons';

const tight = (s: string): string => s.normalize('NFC').toLowerCase().replace(/[\s\-‐‑–]/g, '');

// ─── "반영해줘" — 무엇을 어디에 넣을지는 앞에서 말했다 ─────────────────────────

export type ApplyAsk = 'diet' | 'plan' | 'any';
const APPLY = /(?:반영|추가|넣어|담아|옮겨|적어|기록|저장|올려|등록|적용)(?:을|를)?(?:좀)?(?:해|하고|해서)?(?:줘|주세요|줄래|줄래요|주라|주실래요|주십시오|줄수있어|줄수있어요|줄수있나|주실수있나요|놔줘|놔|놓아줘|부탁해|부탁해요|부탁드려요|부탁드립니다|달라고|달라니까|달라구|달라|바람|해|하자|ㄱㄱ|고고)?요?[.!~?ㅎㅋ]*$/;
/** 이 부탁에 들어갈 수 있는 말 — 지우고 남는 것이 있으면 부탁만 한 말이 아니다('하체 루틴 짜서 넣어줘' 는 새로 짜 달라는 말이다) */
const APPLY_WORDS = new RegExp(`(?:${[
  '코치님|코치야|코치|아까|이제까지|그럼|그러면|그리고|이제|자|야|아|음|네|응|오케이|ㅇㅋ|좋아|좋아요|ㅇㅋ|그래|근데|저기|혹시|잠깐만|제발|미안한데',
  '지금까지|여태까지|여태|이제까지|지금|방금전에|방금|아까|조금전에|좀전에|위에|위에서|앞에서|어제|오늘하루|오늘의|오늘|아침|점심|저녁|간식',
  '내가|제가|나는|저는|나|저|네가|니가|너가|코치님이|코치가|우리가|나랑|저랑|너랑|너한테|너에게|코치한테|코치님한테|코치에게|여기에|여기서|여기|대화에서|채팅에서|채팅으로|내|제',
  '말씀드린|말씀하신|위에꺼|아까꺼|말한|말했던|말해준|말해줬던|말해둔|얘기한|얘기했던|얘기해준|이야기한|이야기했던|알려준|알려주신|추천한|추천해준|추천해주신|추천했던|정한|정했던|짜준|짜주신|짠|먹은|먹었던|먹었다고한|적은|입력한|보낸|준|제안한|나눈|했던|한',
  '것들|것|거들|거|걸|건|게|내용들|내용|음식들|음식|식단들|식단|식사들|식사|끼니들|끼니|메뉴들|메뉴|루틴들|루틴|운동들|운동|종목들|종목|플랜|계획|이거|그거|이걸|그걸|이것|그것|이대로|그대로|이렇게|그렇게|이|그|들|기록|목록|탭|페이지|화면|칸|표|앱|쪽',
  '전부다|전부|모두|다|싹|한번에|한꺼번에|한|번에|꼼꼼히|잘|좀|빨리|바로|알아서|깔끔하게|예쁘게|정리해서|정리하고|정리해|정리|모아서|모아|합쳐서|나눠서|분류해서|날짜별로|끼니별로|하나씩|빠짐없이|자동으로|직접|일단',
  '에다가|에다|에서|에게|에도|에만|에|으로|로|을|를|은|는|이랑|랑|이|가|도|만|의|좀|요|[,.!~?ㅎㅋㅠ]',
].join('|').split('|').sort((a, b) => b.length - a.length).join('|')})`, 'g');
const EN_APPLY = /^(?:hey |ok(?:ay)?,? |please |coach,? |can you |could you )*(?:add|log|save|put|record|apply|track)(?: (?:all|everything|what|that|this|those|these|it|them|the|of|i|you|we|i've|i'd|told|said|ate|had|have|mentioned|suggested|recommended|gave|meals?|foods?|exercises?|workout|routine|so far|till now|today|earlier|just|now|about|to|in|into|on|my|me|today's|diet|food|meal|plan|log|tab|please|for))+[.!?]*$/i;
const JA_APPLY = /^(?:コーチ、?)?(?:今まで|さっき|今日|今)?(?:に)?(?:話した|言った|食べた|教えてくれた|おすすめの|その|この)?(?:もの|こと|食事|メニュー|運動|種目|ルーティン|それ|これ)?(?:を)?(?:全部)?(?:今日の)?(?:食事|ルーティン|運動)?(?:タブ|記録)?(?:に)?(?:追加|記録|反映|登録|入れ)(?:して|て)(?:ください|くれる|ね)?[。！？]*$/;
const ZH_APPLY = /^(?:教练[,，]?)?(?:请)?(?:把|将)?(?:我|你)?(?:刚才|刚刚|到现在|今天)?(?:我|你)?(?:说的|吃的|推荐的|讲的)?(?:这些|那些|这个|那个|饮食|食物|运动|动作|训练|东西|内容|全部|都)*(?:加到|记到|放到|添加到|加入|记录到|同步到)(?:今天的?)?(?:饮食|食谱|训练|运动|计划|记录|页|栏|里|中)*(?:吧|里)?[。！？]*$/;

/** 앞에서 말한 것을 넣어 달라는 말인가. 다른 부탁이 섞였으면 null */
export function applyAsk(text: string): ApplyAsk | null {
  const raw = text.replace(/\s+/g, ' ').trim();
  if (raw.length > 90) return null;
  const s = tight(raw);
  const ok = /[가-힣]/.test(s)
    ? APPLY.test(s) && !s.replace(APPLY, '').replace(APPLY_WORDS, '')
    : EN_APPLY.test(raw) || JA_APPLY.test(s) || ZH_APPLY.test(s);
  if (!ok) return null;
  const diet = /식단|음식|먹|끼니|식사|메뉴|아침|점심|저녁|간식|칼로리|\b(?:diet|meals?|foods?|ate)\b|食|饮/i.test(raw);
  const plan = /루틴|운동|종목|플랜|\b(?:routine|workout|exercises?|plan)\b|ルーティン|種目|訓練|训练|动作|运动/i.test(raw);
  if (diet === plan) return 'any';
  return diet ? 'diet' : 'plan';
}

/**
 * "바꿔달라고" · "바꿔줘" · "그렇게 해줘" · "빼달라니까" — 무엇을 바꿀지는 앞에서 말했다(1/2 회원 의견: 이 말에 코치가 엉뚱한 답을 했다).
 * 앱이 앞의 말에서 찾아 연다(services/coachAnswer.ts). 다른 말이 섞였으면("더 짧게 바꿔줘") false — 그 말은 코치가 답한다.
 */
const CHANGE = new RegExp('(?:(?:바꿔|바꾸어|변경(?:해)?|교체(?:해)?|수정(?:해)?|고쳐|(?:그렇게|그대로|이대로|그걸로|그거로|그쪽으로|말한대로|말한거로|추천대로|(?:네|니|코치)말대로)(?:좀)?(?:다)?해)'
  + '(?:줘봐|줘라|줘|주세요|주라고|주라|줄래|줄래요|주실래요|주시겠어요|줄수있어|줄수있어요|줄수있나|놔줘|놔|부탁해|부탁해요|부탁드려요|부탁드립니다)?'
  + '|(?:바꿔|변경해|교체해|고쳐|빼|지워|넣어|추가해|반영해|해)(?:달라(?:고|니까|구|는거야|는거예요|는말이야|는건데)|주라고|줘야지)(?:요|했잖아요?|했는데요?|했어요?|했다|했음|몇번말해요?)?)요?[.!~?…ㅎㅋㅠㅜ;]*$');
const DO_SO = /^(?:바꿔|변경|교체|수정|고쳐|빼|지워|넣어|추가|반영)/;
const AGAIN = /(?:아니|그니까|그러니까|그러니깐|진짜|왜안|아오|하|쫌|당장|얼른|지금당장)/g;
/** change: 바꿔 달라고 조르는 말 · do: '그렇게 해줘' — 앞에 걸어 둔 것이 있을 때만 그것이다(코치가 물은 다른 것에 답한 말일 수 있다) */
const EN_CHANGE = /^(?:(?:please|just|i said|so|ok(?:ay)?|yes|no|then|can you|could you|coach)[, ]+)*(change|switch|swap|replace|do) (?:it|that|them)(?: (?:then|now|please|for me|already))*[.!?]*$/i;
const JA_CHANGE = /^(?:だから|いや|はい|じゃあ|うん|お願い)?、?(?:それ[にを]?)?(?:変えて|替えて|変更して)(?:よ|ください|くれる|ほしい|ってば|って言ったのに)?[。！？!?]*$/;
const ZH_CHANGE = /^(?:我说|那|好|请|快)?[，,]?(?:就)?(?:帮我|给我)?(?:换|改)(?:掉|吧|啊|呀|一下|过来)*[。！!]*$/;
export function changeAsk(text: string): 'change' | 'do' | null {
  if (!/[가-힣]/.test(text)) {
    const x = text.replace(/\s+/g, ' ').trim();
    const en = EN_CHANGE.exec(x);
    return en ? (en[1].toLowerCase() === 'do' ? 'do' : 'change') : JA_CHANGE.test(x) || ZH_CHANGE.test(x) ? 'change' : null;
  }
  const s = tight(plainKo(text).replace(/\s+/g, ' ').trim());
  if (s.length > 40 || /식단|음식|먹|끼니|식사|메뉴|아침|점심|저녁|간식|칼로리/.test(s)) return null;
  const m = CHANGE.exec(s);
  if (!m || s.slice(0, m.index).replace(AGAIN, '').replace(APPLY_WORDS, '')) return null;
  return DO_SO.test(m[0]) ? 'change' : 'do';
}

/** 부르는 부위 이름 → 부위. 긴 것부터 */
export const PART_KO: readonly (readonly [string, readonly Part[]])[] = [
  ['상체', ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'forearms']], ['하체|다리', ['legs']], ['가슴', ['chest']], ['어깨', ['shoulders']],
  ['이두(?:근)?', ['biceps']], ['삼두(?:근)?', ['triceps']], ['전완(?:근)?', ['forearms']], ['복근|코어', ['abs']], ['팔', ['biceps', 'triceps', 'forearms']], ['등', ['back']],
];

// ─── 운동 넣기 · 빼기 · 바꾸기 ───────────────────────────────────────────────

/** 오늘만인가 앞으로 계속인가. null = 말하지 않았다(창에서 고른다) */
export type Scope = 'today' | 'plan';
export interface HeardMove {
  /** 알아듣지 못한 다른 말이 같이 있었다 — 그 말은 코치가 답해야 한다(services/coachAnswer.ts) */
  rest?: true;
  scope: Scope | null;
  /** 말한 날(루틴의 몇 번째 날). 없으면 오늘 할 날 */
  day?: number;
  add: string[];
  drop: string[];
  swap: [string, string][];
}
export interface MoveCtx {
  plan: Plan | null;
  /** 오늘 할 날 */
  today: number;
  /** 오늘 실제로 할 종목(오늘만 바꾼 것까지) */
  ids: readonly string[];
  place: Place;
  kit?: Set<string>;
  /** 목록에 보이는 종목인가. 그림이 없어 숨긴 종목은 코치도 새로 넣지 않는다(12/30) */
  shown?: (id: string) => boolean;
  pain: readonly Joint[];
  show: (ko: string) => string;
}

const LINK = '(?:이랑|랑|하고|과|와|,|및|그리고|and|&|と|、|和|，)?';
const LIST = `((?:⟦\\d⟧${LINK})*⟦\\d⟧)`;
const FORMS: readonly [RegExp, 'add' | 'drop' | 'swap'][] = [
  [new RegExp(`^(?:please|canyou|couldyou)*add${LIST}(?:please)?$`), 'add'],
  [new RegExp(`^(?:please|canyou|couldyou)*(?:remove|drop|delete|takeout)${LIST}(?:please)?$`), 'drop'],
  [new RegExp('^(?:please|canyou|couldyou)*(?:swap|replace|change)⟦(\\d)⟧(?:for|with|to)⟦(\\d)⟧(?:please)?$'), 'swap'],
  [new RegExp(`^${LIST}(?:を|も)?(?:追加|入れ)(?:して|て)(?:ください|ほしい|くれる)?$`), 'add'],
  [new RegExp(`^${LIST}(?:を)?(?:外して|抜いて|削除して)(?:ください|ほしい)?$`), 'drop'],
  [new RegExp('^⟦(\\d)⟧(?:を|の代わりに)⟦(\\d)⟧(?:に|を)(?:変えて|替えて|入れて)(?:ください)?$'), 'swap'],
  [new RegExp(`^(?:请)?(?:帮我)?(?:加上|加入|添加|加)${LIST}(?:吧)?$`), 'add'],
  [new RegExp(`^(?:请)?(?:帮我)?(?:把|将)?${LIST}(?:加上|加进去|加入|加到|添加到|添加|加进|加)(?:去)?(?:吧)?$`), 'add'],
  [new RegExp(`^(?:请)?(?:帮我)?(?:把|将)?${LIST}(?:去掉|删掉|删除|拿掉)(?:吧)?$`), 'drop'],
  [new RegExp('^(?:请)?(?:帮我)?(?:把|将)⟦(\\d)⟧(?:换成|改成)⟦(\\d)⟧(?:吧)?$'), 'swap'],
];
// 한국어는 말 차례가 자유롭다. 종목 · 하는 말 · 이어 주는 말만 남기고 나머지를 지운 뒤, 모르는 글자가 하나라도 남으면 읽지 않는다
export const PLEASE = '(?:줘봐|줘|주세요|주셈|주십쇼|줄래|주라|주실래|줄수있어|줄수있나|줄수있을까|주실수있어|주실수있나|주실수있을까|놔줘|놔주세요|놓아줘|달라|놔|놔라|놓자|주면돼|주면좋겠어|주이소|주시면감사하겠습니다|주시면돼|라|ㄱㄱ|고고)?(?:요|용|잉)?';
const WANT = '고싶(?:어|은데|습니다|다)요?';
const KO_DO: readonly [RegExp, string][] = [
  [new RegExp(`(?:빼|지우|삭제하|제외하|없애)(?:${WANT})|(?:빼|지워|없애|(?:제외|삭제)(?:해|시켜))${PLEASE}(?!고|먹|서|야|도|지|면)|(?:뺄|지울|제외할|삭제할)(?:래|게)요?`, 'g'), 'D'],
  [/(?:빼|지우|삭제하|제외하|없애)자|(?:삭제|제외)(?=부탁|$)/g, 'D'],
  [/(?:빼|지우|삭제하|제외하|없애)고/g, 'd'],
  [new RegExp(`(?:바꿔|교체(?:해|좀)?|변경(?:해|좀)?|대체(?:해)?)${PLEASE}(?!야|도|서|면)|(?:바꾸|교체하|변경하|대체하)${WANT}|(?:바꿀|교체할|변경할|대체할)(?:래|게)요?`, 'g'), 'S'],
  [/(?:넣어주|넣|추가해주|추가하)고(?!싶)/g, 'a'],
  [new RegExp(`(?:추가하|넣)${WANT}|(?:추가(?:해|좀)?|넣어|포함(?:해|시켜)|껴|끼워|더해|반영해)${PLEASE}(?!야|도|서|면|봤|놨|둬야)|(?:추가할|넣을)(?:래|게)요?|(?:추가하|넣)자`, 'g'), 'A'],
  [new RegExp(`하${WANT}|(?:할래|할게)요?|하자`, 'g'), 'H'],
];
const KO_SKIP = new RegExp([
  '(?:맨)?(?:마지막|끝|처음|중간|뒤|앞)에', '(?:이제)?안(?:H|할거야|할거에요|할거예요|함)', '왜없(?:냐|어|지|나)요?', '(?:오늘)?(?:사람|줄)(?:이|도)?(?:너무)?많아서', '(?:시간|기구|자리)(?:이|가)?(?:없음|없어(?!서)|없네)요?', '(?:뱃살|살|체력|자세|라인)(?:이|을)?때문에요?', '(?:이|가)?(?:너무)?지겨움', 'ㄱ+|고고', '둘다|셋다|전부다?|모두|다같이', '계속그렇게|그렇게(?:할거야|할게요?|해줘요?|H)?',
  '부탁(?:드립니다|드릴게|드려|해)?요?', '좀|그냥|걍|꼭|같이|또|제발|얼른|빨리|추가로|대신에?좀|더(?=[AaH])|하나(?:만|씩)?(?=[AaDH더])',
  '(?:\\d+|한|두|세|네|다섯)세트(?:씩|만)?|\\d+[회개](?:씩)?',
  '(?:오늘은?)?(?:시간|기구|자리)(?:이|가)?(?:별로)?(?:없어서|없으니까?|없는데|꽉?차서)', '(?:너무|별로)?(?:하기)?싫(?:어서|으니까?|은데|어요?|다)', '(?:도저히)?못하겠(?:음|어서|어요?|는데|다|습니다)',
  '(?:너무)?(?:힘들|재미없|재미가없)(?:어서|어요?|다|음|은데|는데)', '지겨워(?:서|요)?|지루해(?:서|요)?',
  '(?:허리|무릎|어깨|손목|팔꿈치|목|발목|등|가슴|허벅지|햄스트링|골반|고관절)(?:뒤|앞|쪽|안쪽|바깥쪽)?(?:가|이|도)?(?:좀|너무|살짝|자꾸|계속|또)?(?:아파|아프|아픈|안좋|불편|땡[기겨]|당[기겨]|뻐근|쑤시|쑤셔|시큰|결려|저려)(?:서|요|니까?|네요?|은데|해서|한데|데|가|거든요?|다)?(?:그러는데|그런데|그래서)?', '(?:못|몬)하겠[가-힣]{0,3}', '그?자리에', '(?:도)?하게', '(?:갈게|가자|갈래)요?',
].join('|'), 'g');
/** 부르는 이름 · 흔한 오타 → 앱의 이름 */
const SPELL: readonly [RegExp, string][] = [[/렛\s?풀/g, '랫풀'], [/푸[쉬시]\s?(업|다운)/g, '푸시$1'], [/벤[취]/g, '벤치'], [/스쿼드|스쾃|스퀏/g, '스쿼트'], [/어시스트\s?풀업/g, '어시스티드 풀업'], [/데드\s?리프트/g, '데드리프트'], [/턱걸이/g, '풀업'], [/티\s?바\s?로우/g, 'T바로우'], [/((?:인클라인|디클라인|숄더|플로어)\s?)?덤벨\s?프레스/g, '$1덤벨프레스'], [/(^|[^인])(\s|^)덤벨프레스/g, '$1$2덤벨 벤치프레스'], [/(인클라인\s?)?케이블\s?플라이/g, '$1케이블 크로스오버'], [/인클라인\s?케이블 크로스오버/g, '인클라인 케이블 플라이'], [/(빼고|말고|대신에?|넣고|날에|데이에|루틴에)(?=[가-힣])/g, '$1 ']];
/** [부른 말, 그 말이 든 종목 이름, 가장 흔한 것] — 루틴에 든 것 가운데 하나로 좁혀질 때만 쓴다 */
const NICK: readonly [RegExp, string, string | null][] = [
  [/인클라인덤벨(?:벤치)?(?:프레스)?/, '인클라인덤벨프레스', 'incdbpress'], [/인클라인/, '인클라인', null], [/체스트프레스/, '체스트프레스', 'chestpressmc'], [/숄더프레스/, '숄더프레스', null],
  [/벤치(?:프레스)?/, '벤치프레스', 'bench'], [/스쿼트/, '스쿼트', 'backsquat'], [/푸시다운/, '푸시다운', 'pushdown'], [/시티드로우/, '시티드케이블로우', 'cablerow'],
  [/랫풀/, '랫풀다운', 'latpull'], [/레그익스(?:텐션)?/, '레그익스텐션', 'legext'], [/사레레|사이드레터럴/, '사이드레터럴', 'latraise'], [/데드/, '데드리프트', 'deadlift'],
];
export const CALL = /^(?:(?:코치님|코치야|코치|그럼|그러면|그리고|아|음|저기|혹시|이제(?!부터)|일단|ㅇㅋ|ㅇㅇ|오키|ㅈㅅ|나|저|난|전|네|응|좋아|좋아요|오케이|hey|ok|okay|coach|コーチ|教练)[,.!~]*)+/;
/** 오늘만 · 앞으로 — 이 말을 지우고 남은 것이 위의 꼴과 딱 맞아야 한다 */
export const TODAY = /오늘만|오늘은|오늘도|오늘의|오늘|이번만|지금|방금|today's|today|今日だけ|今日の?|今天的?/g;
export const ALWAYS = /앞으로(?:는|도)?|계속|쭉|매번|매주|다음부터(?:는)?|이제부터(?:는)?|고정으로|아예|fromnowon|always|これから|以后/g;
const WHERE = /(?:내|제|나의)?(?:저장된)?(?:루틴|운동|플랜|계획|목록|종목|루틴탭|운동탭)(?:탭)?(?:에다가|에다|에서|에|의|안에)|(?:to|from|into|in)(?:my|the)?(?:workout|routine|plan|list)?$|(?:my)?(?:workout|routine|plan)$|ルーティン(?:に|から|の)|運動(?:に|から)|(?:到|在)?(?:的)?(?:训练|计划|运动)(?:计划)?(?:里|中)?/g;
const NOT_NOW = /어제|내일|모레|[월화수목금토일]요일/;

const partOf = (id: string) => exById(id)?.part;
/** 이름 하나에 종목이 여럿이면(딥스 가슴 · 삼두) 그날 종목과 같은 부위로. 지금 장소 · 기구 · 몸으로 못 하면 null */
function pickOne(ids: readonly string[], c: MoveCtx, near: readonly string[]): string | null {
  const ok = ids.filter((id) => { const e = exById(id); return !!e && e.pl.includes(c.place) && (!c.shown || c.shown(id)) && (!c.kit || canDo(id, c.kit)) && !hurtsWhere(id, c.pain).length; });
  const n = (id: string) => near.filter((x) => partOf(x) === partOf(id)).length;
  return [...ok].sort((a, b) => n(b) - n(a))[0] ?? null;
}

/** 한국어 한 줄에서 [종목들][하는 말] 의 차례만 남겨 읽는다. a · A 넣기, d · D 빼기, S 바꾸기, H 하고 싶다, I 말고 · 대신, R ~로 */
function koMove(raw: string, go: (adds: string[], drops: string[], pair: boolean) => HeardMove | null): HeardMove | null {
  let s = raw;
  const sets = /(?:\d+|한|두|세|네|다섯)세트|\d+[회개]/.test(s);
  const hurt = /아파|아프|아픈|안좋|불편|땡[기겨]|당[기겨]|뻐근|쑤시|쑤셔|시큰|결려|저려/.test(s);
  // '벤치 자리가 없네요 오늘은 벤치 대신 …' — 앞의 것은 까닭이다
  s = s.replace(/^⟦\d⟧(?:은|는)?(?:자리|기구)(?:이|가|도)?(?:다|꽉)?(?:없|찼|차서)[가-힣]{0,4}(?=⟦)/, '');
  // '벤치 빼지 말고 인클라인만 빼줘' — 앞의 것은 그대로 둔다
  s = s.replace(/⟦\d⟧(?:은|는|을|를)?(?:빼지|바꾸지|건드리지|없애지)(?:는|은)?말고/g, '');
  for (const [re, to] of KO_DO) s = s.replace(re, to);
  s = s.replace(/⟧(?:은|는|을|를)?(?:대신에?|말고|에서)/g, '⟧I').replace(/⟧(?:으로|로)/g, '⟧R')
    .replace(/⟧(?:이랑|랑|하고|과|와|및|그리고|,|을|를|도|은|는|만|이(?!제)|가)+/g, '⟧').replace(KO_SKIP, '').replace(/⟧(?:을|를|도|은|는|만|이(?!제)|가|,)+/g, '⟧').replace(/[,.~!?？ㅋㅎㅠㅜ]|\p{Extended_Pictographic}|\uFE0F/gu, '');
  s = s.replace(/H(?=[AaDS])/g, '');
  if (!/^(?:⟦\d⟧|[AaDdSHIR])+$/.test(s)) return null;
  const nums = (x: string) => [...x.matchAll(/⟦(\d)⟧/g)].map((m) => m[1]);
  const E = '(⟦\\d⟧)';
  // 'A 말고 B' · 'A 빼고 B' · 'A 를 B 로'
  const two = new RegExp(`^${E}[Id]${E}R?[ASH]+$`).exec(s) ?? new RegExp(`^${E}${E}RS+$`).exec(s);
  // 아픈 곳을 말하며 넣어 달라는 것은 코치와 먼저 이야기한다. 빼 달라는 것은 읽는다
  if (hurt && !/^(?:⟦\d⟧)+[Dd]+$/.test(s)) return null;
  if (two) return go(nums(two[2]), nums(two[1]), true);
  // '한 세트 빼 줘' 는 종목을 빼라는 말이 아니다
  if (/[Dd]/.test(s) && sets) return null;
  if (!/^(?:(?:⟦\d⟧)+[AaDd]+)+$/.test(s) || !/[AD]$/.test(s)) return null;
  const adds: string[] = [], drops: string[] = [];
  for (const m of s.matchAll(/((?:⟦\d⟧)+)([AaDd]+)/g)) {
    if (/a/i.test(m[2]) && /d/i.test(m[2])) return null;
    (/a/i.test(m[2]) ? adds : drops).push(...nums(m[1]));
  }
  return go(adds, drops, false);
}

/** 넣어 달라 · 빼 달라 · 바꿔 달라는 말. 이미 그렇게 되어 있거나, 못 하는 종목이 섞였으면 null */
export function hearMove(said: string, c: MoveCtx): HeardMove | null {
  const text = plainKo(said);
  const all = hearOne(text, c);
  if (all) return all;
  // '벤치 넣어줘. 그리고 덤벨컬은 빼줘' — 한마디씩. 종목을 말한 토막을 하나라도 못 알아들으면 읽지 않는다
  if (/아니다|아냐|취소|그냥\s?(?:둬|두)|말까|됐어/.test(text)) return null;
  const cut = (x: string) => x.split(/[.!]+(?=\s)|\n+|[ㅠㅜㅋㅎ]+\s|\s그리고\s/).map((y) => y.trim()).filter(Boolean);
  // 까닭을 앞에 붙인 말 — '시간 없어서 그러는데 푸시다운 빼줘'. 까닭은 못 알아들어도 부탁은 읽는다(답은 코치가 한다)
  return eachBit(cut(text), c) ?? eachBit(cut(text.replace(/((?:[가-힣]서|[은는한인]데|니까|거라)),?\s+/g, '$1\n')), c);
}
function eachBit(bits: string[], c: MoveCtx): HeardMove | null {
  if (bits.length < 2 || bits.length > 4) return null;
  let out: HeardMove | null = null;
  let rest = false;
  for (const b of bits) {
    const m = hearOne(b, c);
    if (!m) { if (readEx(b, c.show).hits.length || /빼|바꿔|바꾸|아파|아프|아픈/.test(b)) return null; if (!NICE.test(b)) rest = true; continue; }
    if (!out) { out = m; continue; }
    if ((out.day ?? c.today) !== (m.day ?? c.today) || (out.scope && m.scope && out.scope !== m.scope)) return null;
    out = { ...out, scope: out.scope ?? m.scope, add: [...out.add, ...m.add.filter((x) => !out!.add.includes(x))], drop: [...out.drop, ...m.drop.filter((x) => !out!.drop.includes(x))], swap: [...out.swap, ...m.swap] };
  }
  // 같은 종목을 넣고 빼라는 말이 되면 알아듣지 못한 것이다
  return out && !out.add.some((x) => out!.drop.includes(x)) ? (rest ? { ...out, rest: true } : out) : null;
}
/** 인사 — 답할 말이 없는 토막 */
const NICE = /^(?:코치(?:님|야)?|안녕(?:하세요)?|고마워요?|감사(?:합니다|해요)|부탁(?:해요?|드려요|드립니다)|네|응|ㅎ+|ㅋ+|thanks?|thank you|please|hi|hey(?: coach)?)[\s!~.,ㅎㅋ]*$/i;
function hearOne(text: string, c: MoveCtx): HeardMove | null {
  if (!c.plan?.days.length || text.length > 160 || /[⟦⟧]/.test(text) || NOT_NOW.test(text)) return null;
  const seen = readEx(SPELL.reduce((x, [re, to]) => x.replace(re, to), text).replace(/[.!~ㅋㅎㅠㅜ。！?？]+\s*$/g, ''), c.show);
  if (/\?|？/.test(text) && !/(?:줄래요?|[줄실]\s?수\s?있[가-힣]{1,4}|실래요?)\s*[?？]\s*$/.test(text)) return null;
  const ko = /[가-힣]/.test(text);
  let s = seen.s.replace(CALL, '');
  if (ko) {
    const all = c.plan.days.flatMap((d) => d.ids);
    for (const [re, word, best] of NICK) {
      if (seen.hits.length > 8 || !re.test(s)) continue;
      const mine = [...new Set([...c.ids, ...all])].filter((id) => tight(exById(id)?.n ?? '').includes(word));
      const here = mine.filter((id) => c.ids.includes(id));
      const ids = best && (mine.includes(best) || !mine.length) ? [best] : here.length === 1 ? here : mine.length === 1 ? mine : [];
      if (!ids.length) return null;
      s = s.replace(re, `⟦${seen.hits.length}⟧`);
      seen.hits.push(ids);
    }
  }
  if (ko && !seen.hits.length) return hearPart(s, c);
  if (!seen.hits.length || seen.hits.length > 8) return null;
  let scope: Scope | null = null;
  s = s.replace(ALWAYS, () => { scope = 'plan'; return ''; });
  // 날 이름 — '하체 날에 런지 추가해줘'
  let day: number | undefined;
  const names = c.plan.days.map((d, i) => ({ i, n: [tight(d.name), tight(c.show(d.name))].filter((x) => x.length > 0) }));
  for (const { i, n } of [...names.slice(c.today), ...names.slice(0, c.today)]) {
    for (const w of n) {
      const re = new RegExp(`(?:다음)?${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:(?:운동)?(?:하는)?(?:데이|날|day)(?:에다가|에다|에서|에|마다|엔|은|는|의)?|(?:운동|루틴)?(?:에다가|에다|에서|에|마다))`);
      if (day === undefined && re.test(s)) { day = i; s = s.replace(re, ''); }
    }
  }
  const today = TODAY.test(s);
  TODAY.lastIndex = 0;
  s = s.replace(TODAY, '');
  if (day !== undefined && day !== c.today) { if (today) return null; scope = 'plan'; } else if (today) scope = scope ?? 'today';
  s = s.replace(WHERE, '').replace(CALL, '').replace(/^[,.]+|[,.]+$/g, '');
  const find = (k: string): readonly string[] => seen.hits[Number(k)] ?? [];
  const p = c.plan;
  const baseOf = (i: number): readonly string[] => (i === c.today ? c.ids : p.days[i].ids);
  const go = (adds: string[], drops: string[], pair: boolean): HeardMove | null => {
    // 뺄 종목이 오늘 할 날에 없으면 그 종목이 든 날 이야기다. 하루로 좁혀질 때만
    let at = day ?? c.today;
    if (day === undefined && drops.length && !drops.every((k) => find(k).some((id) => baseOf(at).includes(id)))) {
      const on = p.days.flatMap((_, i) => (drops.every((k) => find(k).some((id) => baseOf(i).includes(id))) ? [i] : []));
      if (scope === 'today' || on.length !== 1) return null;
      at = on[0]; scope = 'plan';
    }
    const base = baseOf(at);
    const out: HeardMove = { scope, ...(at !== c.today || day !== undefined ? { day: at } : {}), add: [], drop: [], swap: [] };
    for (const k of drops) {
      const id = find(k).find((x) => base.includes(x));
      if (!id) return null;
      if (!out.drop.includes(id)) out.drop.push(id);
    }
    for (const k of adds) {
      const ids = find(k);
      if (ids.some((id) => base.includes(id))) { if (pair) return null; continue; }
      const id = pickOne(ids, c, pair ? out.drop : base);
      if (!id) return null;
      if (!out.add.includes(id)) out.add.push(id);
    }
    if (pair) return { ...out, add: [], drop: [], swap: [[out.drop[0], out.add[0]]] };
    // 그날 마지막 한 종목은 뺄 수 없다
    if (out.drop.length && out.drop.length >= base.length + out.add.length) return null;
    return out.add.length || out.drop.length ? out : null;
  };
  if (ko) return koMove(s, go);
  for (const [re, kind] of FORMS) {
    const m = re.exec(s);
    if (!m) continue;
    if (kind === 'swap') return go([m[2]], [m[1]], true);
    const list = [...m[1].matchAll(/⟦(\d)⟧/g)].map((x) => x[1]);
    return kind === 'drop' ? go([], list, false) : go(list, [], false);
  }
  return null;
}

/**
 * 부위로 빼고 남기기 — "등 운동 빼줘" · "등이랑 복근은 오늘 안 할래" · "오늘은 가슴만 할래"(1/2). 오늘 할 날의 종목에서만 찾는다.
 * 한 줄 전체가 이 꼴일 때만. 그날 종목이 그 부위뿐이거나 하나도 없으면 null — 코치가 답한다.
 */
// '팔 · 다리 빼줘' 는 살 이야기일 수 있다 — 운동이라고 했을 때만
const P_ONE = `(?:(?:상체|하체|가슴|어깨|이두(?:근)?|삼두(?:근)?|전완(?:근)?|복근|코어|등)(?:쪽)?(?:운동|종목|부위)?|(?:팔|다리)(?:쪽)?(?:운동|종목))(?:들)?`;
const P_LIST = `((?:${P_ONE}(?:이랑|랑|하고|과|와|,|및|그리고)?)+?)`;
const P_TAIL = '(?:은|는|을|를|도)?(?:좀|그냥|걍|다|전부|모두|싹)*';
const P_DROP = new RegExp(`^${P_LIST}${P_TAIL}(?:(?:빼|지워|없애|(?:제외|삭제)(?:해|시켜))${PLEASE}|(?:빼|지우|제외하|없애)(?:고싶(?:어|은데|습니다|다)|자)요?|(?:뺄|지울|제외할)(?:래|게)요?|안(?:할래|할게|할거야|할거예요|할거에요|하고싶(?:어|은데|다))요?)$`);
const P_ONLY = new RegExp(`^${P_LIST}만(?:좀|그냥|걍)*(?:할래|할게|할거야|할거예요|할거에요|하고싶(?:어|은데|습니다|다)|하자|해${PLEASE}|남겨${PLEASE}|남기고다?(?:빼|지워)${PLEASE})요?$`);
function readPart(raw: string): { scope: Scope | null; only: boolean; parts: Set<Part>; word: string } | null {
  let scope: Scope | null = null;
  let s = raw.replace(ALWAYS, () => { scope = 'plan'; return ''; });
  s = s.replace(TODAY, () => { scope = scope ?? 'today'; return ''; }).replace(WHERE, '').replace(CALL, '').replace(/[,.!~ㅎㅋㅠㅜ]+$/g, '').replace(/^[,.]+/, '');
  const only = P_ONLY.exec(s);
  const m = only ?? P_DROP.exec(s);
  // '가슴 빼고 싶어' 는 살을 빼고 싶다는 말이다
  if (!m || (!only && /(?:빼고싶|빼자|뺄)/.test(s) && !/운동|종목|부위/.test(s))) return null;
  let words = m[1];
  const parts = new Set<Part>();
  for (const [re, ps] of PART_KO) words = words.replace(new RegExp(re, 'g'), () => { ps.forEach((p) => parts.add(p)); return ''; });
  return { scope, only: !!only, parts, word: m[1].replace(/(?:쪽|운동|종목|부위|들)+$/, '') };
}
const isIn = (parts: ReadonlySet<Part>) => (id: string): boolean => { const p = partOf(id); return !!p && parts.has(p); };
/** 오늘 할 운동에 없는 부위를 빼 달라고 했다 — 그 부위 이름. AI 에게 보내면 없는 것을 뺐다고 답한다 */
export function partMissing(text: string, c: MoveCtx): string | null {
  if (!c.plan || !c.ids.length || text.length > 60 || NOT_NOW.test(text) || /\?|？/.test(text)) return null;
  const r = readPart(tight(plainKo(text)).replace(CALL, ''));
  return r && !r.only && !c.ids.some(isIn(r.parts)) ? r.word : null;
}
function hearPart(raw: string, c: MoveCtx): HeardMove | null {
  const r = readPart(raw);
  if (!r) return null;
  const { scope, only } = r;
  const mine = isIn(r.parts);
  const hit = c.ids.filter(mine);
  const drop = only ? c.ids.filter((id) => !mine(id)) : hit;
  if (!hit.length || !drop.length || drop.length >= c.ids.length) return null;
  // '가슴만 할래' 는 루틴이라고 하지 않았으면 오늘 이야기다
  return { scope: scope ?? (only ? 'today' : null), add: [], drop: [...drop], swap: [] };
}

/** 루틴 · 운동을 짜 달라고 한 말인가 — 그 답에 적힌 종목들은 넣을 것이 된다 */
const MAKE = /(?:루틴|운동|플랜|종목|프로그램)[^.?!]{0,14}(?:짜|추천|만들|구성|알려|정해|골라|뽑아|제안)|(?:짜|추천|만들|구성)[^.?!]{0,8}(?:루틴|운동|플랜|종목)|\b(?:make|give|build|suggest|recommend|create|plan)\b[^.?!]{0,30}\b(?:workout|routine|exercises?|plan)\b|(?:メニュー|ルーティン|種目)[^。？]{0,8}(?:組|作|教え|おすすめ)|(?:安排|推荐|制定|给我)[^。？]{0,10}(?:训练|动作|运动|计划)/i;
export const askedRoutine = (text: string): boolean => MAKE.test(text) && !/식단|먹|메뉴 추천|meal|diet|食|饮食/i.test(text);

/** 코치 답에 적힌 종목들 — 못 하는 종목 · 이미 있는 종목 · 같은 동작은 뺀다. 바꾸라 · 피하라는 줄의 종목은 읽지 않는다 */
const AVOID_LINE = /대신|말고|빼고|피하|피해|금지|하지\s?마|줄이|쉬[세어]|제외|instead|avoid|skip|代わり|避け|代替|避免|不要/i;
export function exInReply(reply: string, c: MoveCtx, all: boolean): string[] {
  const out: string[] = [];
  for (const line of reply.split(/\n|(?:[.!?。])\s/)) {
    if (AVOID_LINE.test(line)) continue;
    for (const ids of readEx(line.slice(0, 400), c.show).hits) {
      const id = pickOne(ids, c, [...c.ids, ...out]);
      if (id && !out.includes(id) && !hasSimilar(out, id) && (all || !hasSimilar(c.ids, id))) out.push(id);
    }
  }
  return out.slice(0, 10);
}

// ─── 체중 ──────────────────────────────────────────────────────────────────

const W_WORD = /몸무게|체중|공복|재\s?보니|재\s?봤|쟀|재니까|달아\s?보니|인바디|체중계|\bweigh(?:ed|t|s)?\b|\bscale\b|体重|体重計|体重秤/i;
const W_NOT = /때\s|때는|였는데|이었는데|였었|시절|목표|까지|싶|되면|이면|였을|이었을|때는|예전|작년|옛날|지난|저번|전에는|원래|어제|그제|며칠|처음|시작할|평균|정상|표준|적정|이상적|여자|남자|키로수|들었|들어요|들고|세트|벤치|스쿼트|데드|덤벨|바벨|중량|무게로|프레스|컬|야\s?하|해야|려면|려고|예상|\b(?:goal|target|want|used to|was|yesterday|last|bench|squat|deadlift|dumbbell|should|if)\b|目標|昨日|先週|目标|昨天|以前/i;
const DIGIT = '일이삼사오육칠팔구';
/** '칠십이 키로' · '백오 킬로' */
const koKg = (s: string): number[] => [...s.matchAll(/(?:^|\s)(백)?(?:([이삼사오육칠팔구])?(십))?([일이삼사오육칠팔구])?\s?(?:점\s?([일이삼사오육칠팔구])\s?)?(?:키로|킬로|kg)(?!\s?(?:이나|정도|쯤|가까이)?\s?(?:빠|줄|감량|쪘|늘|증량|더|덜))/gi)]
  .map((m) => (m[1] ? 100 : 0) + (m[3] ? (m[2] ? DIGIT.indexOf(m[2]) + 1 : 1) * 10 : 0) + (m[4] ? DIGIT.indexOf(m[4]) + 1 : 0) + (m[5] ? (DIGIT.indexOf(m[5]) + 1) / 10 : 0)).filter((n) => n > 0);
/** 오늘 잰 체중(kg). known = 지금 알고 있는 체중 — 너무 다르면 다른 숫자로 본다 */
export function hearWeight(text: string, known: number | null): number | null {
  const s = text.normalize('NFC').replace(/\s+/g, ' ').slice(0, 200);
  if (!W_WORD.test(s) || W_NOT.test(s.replace(/까지\s?(?=내려|빠졌|줄었|올라|왔)/g, ' ')) || OTHER_SAID.test(s) || /\?|？/.test(s)) return null;
  const nums: number[] = koKg(s);
  for (const m of s.matchAll(/(\d{2,3}(?:\.\d{1,2})?)\s?(kg|㎏|킬로그램|킬로|키로|キロ|公斤|斤|lbs?|pounds?|cm|센치|센티|%|세|살|분|시|일|kcal|칼로리|g|월|번|회)?/gi)) {
    const unit = (m[2] ?? '').toLowerCase();
    if (unit && !/^(?:kg|㎏|킬로그램|킬로|키로|キロ|公斤)$/.test(unit)) { if (/lb|pound|^斤$/.test(unit)) return null; continue; }
    const after = s.slice(m.index! + m[0].length);
    // '2kg 빠졌어' · '10킬로 감량' 은 바뀐 만큼이다. '71.8로 줄었어' 는 지금 체중이다
    if (/^\s?(?:이나|정도|쯤|가까이)?\s?(?:빠|줄|감량|쪘|늘|증량|더|덜|차이|lost|gained|減|増|瘦|胖)/.test(after)) continue;
    nums.push(Number(m[1]));
  }
  // 인바디 표를 읽어 준 말 — '체중 71.9 골격근 34.2'. 체중 바로 뒤의 숫자만
  const named = /골격근|근육량|체지방/.test(s) ? /(?:체중|몸무게)[^\d가-힣]{0,3}(?:은|는|이|가)?\s?(\d{2,3}(?:\.\d{1,2})?)/.exec(s) : null;
  const ok = named ? [Number(named[1])].filter((n) => n >= 30 && n <= 250) : [...new Set(nums)].filter((n) => n >= 30 && n <= 250);
  if (ok.length !== 1 || (known && Math.abs(ok[0] - known) > known * 0.2)) return null;
  return Math.round(ok[0] * 10) / 10;
}

// ─── 못 먹는 음식 ───────────────────────────────────────────────────────────

const AV_NOT = /있었|했었|어릴|어렸|옛날|예전|괜찮|나았|없어졌|오늘|아침|점심|저녁|간식|시간|바빠|바쁘|배불|배부|많이|아직|이제|자주|요즘|매일|더\s|다\s못|하나도|제대로|잘\s?못\s?(?:챙|먹고)|돈|비싸|없어서|때문에|\?|？|까요|나요|다이어트|참/;
/** 회원이 못 먹는다고 한 음식 — 내 정보의 '못 먹는 음식'에 넣을 말. had = 이미 적힌 것 */
export function hearAvoid(text: string, had: string): string[] {
  const s = plainKo(text).normalize('NFC').replace(/못\s?먹는다(?=[\s.!~]|$)/g, '못 먹어').replace(/\s+/g, ' ').replace(/(두드러기|발진|알레르기|알러지)\s?(?:가\s?)?(?:나요|나서|나거든요?|나는데)/g, '$1 남').trim().slice(0, 200);
  if (OTHER_SAID.test(s) || AV_NOT.test(s)) return [];
  const words: string[] = [];
  for (const one of s.split(/[.!。！\n]/)) {
    if (/유당\s?불내증|lactose intoleran/i.test(one)) { words.push('우유'); continue; }
    const m = /^(.+?)(?:만|을|를)?\s?(?:먹|마시)으?면\s?(?:자꾸\s?|항상\s?|꼭\s?|바로\s?)?(?:두드러기|발진|알레르기|알러지|배탈|설사|(?:입술|목|혀|얼굴|몸)[이가은도]?\s?(?:붓|부어|가려|간지))/.exec(one)
      ?? /^(.*?)(?:을|를|은|는|이|가)?\s?(?:알레르기|알러지)(?:가|도|는)?\s?(?:있|이에요|예요|입니다|이야|야|임|이라|라서|있음)/.exec(one)
      ?? /^(.*?)(?:을|를|은|는|도)?\s?(?:(?:아예|전혀|절대|원래|진짜|정말|아무리\s?해도|잘)\s?)*못\s?(?:먹|마셔|마시)(?:어요?|습니다|음|거든요?|는데요?|는\s?편|는\s?체질|고|$)/.exec(one)
      ?? /\bi(?:'m| am) allergic to (.+)$/i.exec(one) ?? /\bi (?:can'?t|cannot|don'?t) eat (.+)$/i.exec(one)
      ?? /^(?:私は)?(.+?)(?:の)?アレルギーが?(?:あ|で)/.exec(one) ?? /^(?:私は)?(.+?)[がは]食べられ(?:ない|ません)/.exec(one)
      ?? /^我?对(.+?)过敏/.exec(one) ?? /^我?不能吃(.+)$/.exec(one);
    if (!m) continue;
    const txt = m[1].replace(/^(?:(?:코치님?|코치야|나|난|나는|저|전|저는|제가|내가|사실|참고로|근데|그리고|원래|아|참)[,\s]+)+/, '').trim();
    if (!txt) continue;
    if (/[가-힣]/.test(txt)) {
      const list = foodsIn(txt.replace(/거$/, '음식'));
      if (!list || list.length > 4 || list.some((f) => f.vague || /\d/.test(f.n) || f.n.length > 10)) continue;
      words.push(...list.map((f) => f.n));
    } else if (txt.length <= 40) words.push(...txt.split(/\s*(?:,|\band\b|\bor\b|、|と|和)\s*/i).filter((x) => x && x.length <= 20));
  }
  const known = avoidOf(had);
  return [...new Set(words)].filter((w) => !(known && known.test(w)) && !had.includes(w)).slice(0, 4);
}

// ─── 가진 기구 ─────────────────────────────────────────────────────────────

const HOME_WORD: readonly [Kit, RegExp][] = [['db', /덤벨|아령|\bdumbbells?\b|ダンベル|哑铃/i], ['band', /밴드|\b(?:resistance )?bands?\b|バンド|チューブ|弹力带/i], ['bar', /턱걸이\s?바|철봉|풀업\s?바|치닝\s?디핑|\bpull-?\s?up bar\b|懸垂バー|单杠/i], ['bench', /벤치(?!\s?프레스)|\bbench\b(?! press)|ベンチ(?!プレス)|卧推凳/i]];
const GYM_WORD: readonly [Kit, RegExp][] = [['rack', /(?:스쿼트|스쾃|파워)\s?랙|\b(?:squat|power) racks?\b|(?:スクワット|パワー)ラック|深蹲架/i], ['bb', /바벨|\bbarbells?\b|バーベル|杠铃/i], ['db', /덤벨|\bdumbbells?\b|ダンベル|哑铃/i], ['cb', /케이블|\bcables?\b|ケーブル|龙门架/i], ['sm', /스미스/i], ['mc', /(?:^|[에엔는은이도]\s)머신(?:류)?|기계|\bmachines?\b(?!.*smith)|マシン|器械/i]];
const HAVE = /있어|있습|있음|있거든|있는데|있고|샀|생겼|구했|장만|구매했|마련했|들였|\bi (?:have|got|bought)\b|\bthere(?:'s| is| are)\b|あります|買い|买了|有/i;
const LACK = /없으니|없어|없습|없음|없거든|없는데|없고|없네|버렸|팔았|망가|고장\s?났|처분|\b(?:don'?t|doesn'?t) have\b|\bno\b|ありません|ない|没有/i;
const KIT_NOT = /오늘|지금|방금|자리|사람|다\s?(?:쓰|차)|줄\s?서|붐|\?|？|까요|나요|살까|사려|사고\s?싶|빌|없으면|있으면|없을|있을|있다면|추천|어제|내일|잠깐|today|right now|今日|今天/i;
export interface HeardKit { add: Kit[]; drop: Kit[] }
/** 집에 있는 기구 · 헬스장에 없는 기구. have = 지금 앱이 아는 기구(kitOf) */
export function hearKit(text: string, env: Place, have: ReadonlySet<string>): HeardKit | null {
  const s = text.normalize('NFC').replace(/\s+/g, ' ').slice(0, 160);
  if (KIT_NOT.test(s) || OTHER_SAID.test(s)) return null;
  const yes = HAVE.test(s), no = LACK.test(s);
  if (yes === no) return null;
  if (env === 'home') {
    if (/헬스장|체육관|\bgym\b|ジム|健身房|회사/i.test(s)) return null;
    const list = HOME_WORD.filter(([, re]) => re.test(s)).map(([k]) => k);
    const add = yes ? list.filter((k) => !have.has(k)) : [], drop = no ? list.filter((k) => have.has(k)) : [];
    return add.length || drop.length ? { add, drop } : null;
  }
  // 헬스장은 '우리 헬스장에는 ○○가 없어요' 만 — 있다는 말은 이미 다 있는 것으로 보고 있다
  if (!/헬스장|체육관|우리\s?짐|\bgym\b|ジム|健身房/i.test(s) || !no) return null;
  const drop = GYM_WORD.filter(([, re]) => re.test(s)).map(([k]) => k).filter((k) => have.has(k));
  return drop.length ? { add: [], drop } : null;
}
