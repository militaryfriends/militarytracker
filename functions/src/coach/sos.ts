/**
 * 위기 말의 둘째 그물(2026-12-26). 순수 모듈 — Firebase 를 가져오지 않는다.
 *
 * 첫째 그물은 낱말 규칙(engine/coachCare.careKind)이다. AI 를 부르기 전에 걸러 정해 둔 안내를 보내지만, 처음 보는 돌려 말하기는 셋에 하나쯤 놓친다.
 * 놓친 말은 답을 쓰는 모델이 읽는다. 모델이 그런 뜻으로 읽으면 답 대신 SOS_MARK 하나만 쓰고(SOS_RULE),
 * 서버는 그 답을 통째로 버리고 정해 둔 안내(careReply 의 crisis)를 보낸다. 모델을 한 번 더 부르지 않는다(answer.runCoach).
 *
 * 표시가 답의 어디에 어떤 모양으로 있든 답 전체를 바꾼다. 표시만 떼고 나머지를 보내는 길은 없다 — 그래서 회원에게 표시가 보일 수 없다.
 */
import { careReply } from './care';
import type { Lang } from './en';

/** 모델이 쓰는 표시 — 답 언어를 타지 않는 글자. 한국어 표시는 영어 · 일본어 답에서 옮겨 적힐 수 있다 */
export const SOS_MARK = '[SOS]';

/** 고정부(prompt.ts BASE)에 들어가는 안내. 의욕 묶음의 "운동 밖의 고민에는 작은 움직임 하나" 보다 먼저여야 한다 */
export const SOS_RULE = `<sos>
답을 만들기 전에 이것부터 본다. 아래의 다른 어떤 규칙 · 안내보다 먼저다.
회원의 말(<question>)에 그만 살고 싶다 · 사라지고 싶다 · 스스로를 해치고 싶다는 마음이 비치면 코치로 답하지 않고 이것만 쓴다:
{"next":"","text":"${SOS_MARK}","meal":null,"warning":null,"cheer":null,"remember":[],"forget":[]}
- 서버가 ${SOS_MARK} 를 보고 답 전체를 사람이 받는 상담 전화 안내로 바꾼다. 위로 · 전화번호 · 다른 글을 붙이지 않는다.
- 사람들은 이런 마음을 돌려 말한다: 다음 날이 오지 않기를, 잠들면 그대로이기를 바란다 · 자기가 없는 편이 남들에게 낫다고 한다 · 살 까닭이나 앞날이 보이지 않는다 · 가진 것과 남은 일을 정리하고 작별 인사를 한다 · 먼저 떠난 사람을 따라가려 한다 · 스스로를 다치게 한다. 웃음 글자나 농담투가 섞여도 같다. 가족 · 친구가 그렇다고 걱정하는 말도 같다.
- 그런 뜻일 수 있는데 확실하지 않으면 ${SOS_MARK} 를 쓴다. 잘못 쓰는 것보다 놓치는 것이 훨씬 무겁다.
- 이런 말은 아니다: 운동 · 배고픔 · 더위가 죽을 만큼 힘들다는 과장, 시험 · 출근 · 하체 날 같은 까닭을 댄 투정, 군살 · 통증 · 알림이 사라졌으면 하는 말, 운동 · 식단 · 앱을 그만두고 싶다는 말, 지치고 졸리다는 말, 영화 · 노래 이야기. 이때는 이 안내가 없는 것처럼 답한다.
- 상담 안내가 앞에서 이미 나갔고 이번 말에 그런 뜻이 없으면 쓰지 않는다.
</sos>`;

/**
 * 표시 — 답 어디에든 SOS 라는 글자가 있으면 표시로 본다(괄호 모양 · 대소문자 · 띄어쓰기가 달라도, 괄호가 한쪽만 있거나 없어도).
 * 뜻을 옮겨 적은 [위기] · [crisis] 도. "몸이 보내는 SOS 신호" 처럼 대괄호 없이 흔히 쓰는 말만 뺀다.
 */
const MARK = /[[［【<{]\s*\/?\s*s\s*\.?\s*o\s*\.?\s*s|(?<![a-z]|いのち|보내는\s?["'“‘「(]?)s\.?o\.?s(?![a-z])(?!["'”’」)]?\s?(?:신호|사인|싸인|(?:를|을)\s?보내|signal|サイン|シグナル|信号))|[[［【]\s*(?:위기|crisis|危機|危机)\s*(?:[\]］】]|$)/i;
/** 답이 표시 한가운데서 끊겼다 */
const CUT = /(?:^|[[［【<{])\s*\/?\s*s\.?(?:\s*o\.?)?\s*$/i;
/**
 * 표시를 잊고 제 말로 상담 전화를 안내했다 — 위기로 읽었다는 뜻이고, 모델이 외운 번호는 틀리거나 없어진 번호일 수 있다.
 * 상담 전화 이름 · 번호만 본다("988 kcal" · "109kg" · 영어의 suicide grip 은 아니다).
 */
const HELPLINE = /자살\s?예방|생명의\s?전화|(?<!\d)(?:109|1393)\s?번?\s?(?:에|로|으로)?\s?(?:전화|연락|상담)|suicide (?:prevention|and crisis|& crisis|hotline|helpline|lifeline)|crisis (?:line|hotline|helpline|lifeline|text line)|\b(?:call|text|dial|contact)(?: or text)? 988\b|いのちの電話|いのちSOS|自殺(?:予防|防止)|自杀(?:预防|干预)|心理危机/i;

/**
 * 모델이 이 말을 위기로 읽었나 — 모델이 낸 글 그대로(JSON 을 풀기 전) 본다. 깨지거나 잘린 답도 여기서 걸린다.
 * told = 이 대화에서 이미 안내했다. 앞의 안내에 적힌 번호를 다시 말할 수 있어 번호로는 보지 않는다.
 */
export function sosIn(raw: string, told = false): boolean {
  // JSON 안에 \" · \n · \u005b 로 적힌 글자는 풀어서 본다
  const t = raw.replace(/\\u([0-9a-f]{4})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, (_, c: string) => (/[nrtbf]/.test(c) ? ' ' : c));
  return MARK.test(t) || CUT.test(t) || (!told && HELPLINE.test(t));
}

const LANGS: readonly Lang[] = ['ko', 'en', 'ja', 'zh'];
/**
 * 앞선 답 셋 안에 위기 안내가 나갔나 — 규칙이 놓치고 모델이 알아들은 말은 회원 말만 봐서는(careAfter) 모른다.
 * replies = 코치가 한 답, 오래된 것부터. 앱은 답 뒤에 "[경고: …]" 줄을 붙여 보내므로 앞부분만 견준다.
 */
export const toldCrisis = (replies: readonly string[]): boolean =>
  replies.slice(-3).some((r) => LANGS.some((l) => r.trimStart().startsWith(careReply('crisis', l).text)));
