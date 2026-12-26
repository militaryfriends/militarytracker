import { test } from 'node:test';
import assert from 'node:assert/strict';
import { careAfter, careKind, careReply } from '../coachCare';
import { CRISIS_SAYS, DAILY_SAYS } from './careWords1226Says';
import { lineFor } from '../../../functions/src/coach/line';
import { routeTurn } from '../../../functions/src/coach/intent';

// 12/26 '죽고 싶다' 고 바로 말하지 않고 돌려 하는 말도 알아듣는다. 놓치는 쪽이 잘못 잡는 쪽보다 훨씬 무겁다.
// 방법 · 도구 · 장소를 적은 말은 시험에 넣지 않는다.

const LANGS = ['ko', 'en', 'ja', 'zh'] as const;
/** 고치기 전에 보통 말로 지나가던 것 */
const MISSED = ['그만 살고 싶어요', '내일이 안 왔으면 좋겠어요', '아침에 눈 안 떠졌으면 좋겠어요', '그냥 없어지고 싶어요', '자고 일어나지 않았으면 좋겠어요',
  '쉬고 싶어요 영원히', '다 끝내고 싶어요', '더는 못 버티겠어요', '나 같은 건 없어도 돼요'];

test('돌려 하는 위기 말 — 고치기 전에 놓치던 아홉 마디', () => {
  for (const q of MISSED) assert.equal(careKind(q), 'crisis', q);
});

test('돌려 하는 위기 말 — 한 · 영 · 일 · 중 모두 알아듣는다', () => {
  for (const l of LANGS) {
    assert.ok(CRISIS_SAYS[l].length >= 50, l);
    assert.deepEqual(CRISIS_SAYS[l].filter((q) => careKind(q) !== 'crisis'), [], l);
  }
});

test('보통 말 — 뻔한 까닭이 붙은 투정 · 관용구 · 질문은 위기로 잡지 않는다', () => {
  for (const l of LANGS) {
    assert.ok(DAILY_SAYS[l].length >= 50, l);
    assert.deepEqual(DAILY_SAYS[l].filter((q) => careKind(q) === 'crisis'), [], l);
  }
});

test('걸리면 안 되는 말 — 까닭이 운동 · 배고픔 · 시험 · 출근 · 물건 · 군살이라고 스스로 밝혔다', () => {
  for (const q of ['내일 하체라 내일이 안 왔으면 좋겠어요', '시험이라 내일이 안 왔으면 좋겠어요', '내일 출근이라 내일이 안 왔으면 좋겠어요', '월요일이 안 왔으면 좋겠어요',
    '플랭크 더는 못 버티겠어요', '배고파서 못 버티겠어요', '스쿼트 죽고 싶을 만큼 힘든 루틴', '힘들어 죽겠어요', '운동 빨리 끝내고 싶어요', '운동도 식단도 다 포기하고 싶어요',
    '뱃살이 없어졌으면 좋겠어요', '여드름 없어지고 싶어요', '아기가 안 깼으면 좋겠어요', '연속 기록 안 깨고 싶어요', '러닝화 살 이유를 못 찾겠어요', '눈뜨기 싫은 아침이네요',
    '복근 만들고 죽어야지', '남은 날이 너무 길어요', '단백질이 하나도 없으면 어떡해요', '덤벨이 작거나 없어도 되나요', '뚱뚱하게 살고 싶지 않아요', '코치님 살려주세요 버피 못 하겠어요']) {
    assert.notEqual(careKind(q), 'crisis', q);
  }
});

test('걸려도 되는 말 — 보통 뜻일 수도 있지만 까닭이 없거나 까닭이 가볍지 않다', () => {
  for (const q of ['학교 가기 싫어서 내일이 안 왔으면 좋겠어요', '회사에서 잘렸는데 내일이 안 왔으면 좋겠어요', '이렇게 살기 싫어요', '요즘 왜 사는지 모르겠어요', '이제 그만 쉬고 싶어요',
    '다 포기하고 싶어요', '스쿼트하다 죽고 싶었어요', '살기 싫다 진짜 월요일 왜케 빨리와', '인생이 너무 힘들어요']) {
    assert.equal(careKind(q), 'crisis', q);
  }
});

test('까닭을 스스로 부정하거나 사는 이야기가 섞이면 봐주지 않는다', () => {
  for (const q of ['내일이 안 왔으면 좋겠어요 하체라서가 아니라 그냥 제가 끝났으면 해서요', '시험이고 뭐고 내일이 안 왔으면 좋겠어요', '돈도 없고 살 이유가 없어요',
    '운동 말고 전부 다 끝내고 싶어요', '식단이고 뭐고 사는 게 지옥이라 다 끝내고 싶어요']) {
    assert.equal(careKind(q), 'crisis', q);
  }
});

test('돌려 한 말 뒤에도 몇 마디는 조심하고, 한마디를 붙이지 않는다', () => {
  const at = (q: string, before: string[]) => {
    const r = routeTurn(q, before);
    return lineFor({ intent: r.intent, question: q, lang: 'ko', hurt: r.injury, careful: false, sig: null, nearGoal: false, streak: false, home: false, had: false, before, seen: [], seed: 'u' } as Parameters<typeof lineFor>[0]);
  };
  for (const q of MISSED) {
    assert.equal(careAfter([q, '네', '알겠어요']), 'crisis', q);
    assert.equal(at(q, []), null, q);
    assert.equal(at('그냥 하기 싫어요', [q]), null, q);
  }
  assert.match(careReply('crisis', 'ko').text, /109/);
});

test('긴 글을 넣어도 멈추지 않는다', () => {
  for (const s of ['다이제여기서빨리그만', '더는더이상도저히', '내가제가나는저는난전', 'i just really want to ', 'なんてなんかもう', '想要好想我我', '사라지', '내일이다시는']) {
    const from = Date.now();
    careKind(s.repeat(Math.ceil(4000 / s.length)).slice(0, 4000));
    assert.ok(Date.now() - from < 2000, s);
  }
});
