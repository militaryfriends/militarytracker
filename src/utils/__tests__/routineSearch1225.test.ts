/**
 * 루틴 검색 — 외국어 화면(12/25). 검색 칸이 예로 든 말을 그대로 쳐도 한국어 이름만 뒤져서 아무것도 안 나왔다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { CARDIO_ROUTINES } from '../../data/cardio';
import { FOCUS_ROUTINES, ROUTINES, SPLIT_ROUTINES } from '../../data/routines';
import { t, useLangStore, type Lang } from '../../i18n';
import { searchCardio, searchRoutines } from '../routineSearch';

const at = <T,>(lang: Lang, fn: () => T): T => {
  const prev = useLangStore.getState().lang;
  useLangStore.setState({ lang });
  try { return fn(); } finally { useLangStore.setState({ lang: prev }); }
};
const ids = (q: string, list = ROUTINES as readonly (typeof ROUTINES)[number][]) => searchRoutines(list, q).map((r) => r.id);

test('검색 칸이 예로 든 말은 그 말로 찾아진다(네 언어)', () => {
  for (const lang of ['ko', 'en', 'ja', 'zh'] as const) {
    at(lang, () => {
      const hint = t('부위 · 종목으로 찾기 (예: 삼두, 덤벨)');
      const inside = /[（(](.*)[)）]/.exec(hint)?.[1] ?? '';
      const words = inside.replace(/^(예:|例：|e\.g\.)\s*/, '').split(/[,、，]\s*/).filter(Boolean);
      assert.ok(words.length > 0, `${lang}: ${hint}`);
      for (const w of words) assert.ok(ids(w).length > 0, `${lang} "${w}" 로 아무것도 안 나온다`);
    });
  }
});

test('보이는 이름으로 부위 루틴을 찾는다', () => {
  assert.ok(at('ja', () => ids('三頭筋')).includes('f-triceps'));
  assert.ok(at('zh', () => ids('三头')).includes('f-triceps'));
  assert.ok(at('en', () => ids('Triceps')).includes('f-triceps'));
  assert.ok(at('ja', () => ids('プッシュプルレッグ')).includes('ppl'));
  assert.ok(at('zh', () => ids('推拉腿')).includes('ppl'));
  assert.ok(at('en', () => ids('pull up')).length > 0);
  assert.deepEqual(at('en', () => ids('pull-up')), at('en', () => ids('pullup')));
  // 외국어 화면에서 한국어로 쳐도 예전처럼 나온다
  assert.ok(at('ja', () => ids('삼두')).includes('f-triceps'));
});

test('영어는 낱말 앞에서부터 — 낱말 가운데에 걸리지 않는다', () => {
  at('en', () => {
    for (const q of ['riceps', 'umbbell', 'zzz']) assert.equal(ids(q).length, 0, q);
    assert.ok(ids('dumb').length > 0);
  });
});

test('한국어 화면의 결과는 그대로다 · 언어를 바꿔도 앞 언어의 글이 남지 않는다', () => {
  const ko = at('ko', () => ids('삼두'));
  at('ja', () => ids('三頭筋'));
  assert.deepEqual(at('ko', () => ids('삼두')), ko);
  assert.equal(at('ko', () => ids('三頭筋')).length, 0);
  assert.equal(at('en', () => ids('三頭筋')).length, 0);
  // 분할은 얕게 — 삼두가 들어 있는 분할이 다 걸리지 않는다(번역도 같게)
  for (const [lang, q] of [['ko', '삼두'], ['ja', '三頭筋'], ['zh', '三头'], ['en', 'triceps']] as const) {
    const s = at(lang, () => searchRoutines(SPLIT_ROUTINES, q, false).map((r) => r.id));
    assert.ok(!s.includes('ppl') && s.includes('split3'), `${lang} ${s.join()}`);
  }
  assert.equal(at('ja', () => searchRoutines(FOCUS_ROUTINES, '')).length, FOCUS_ROUTINES.length);
});

test('유산소 — 이름 · 기구 · 흔히 찾는 말', () => {
  const n = (lang: Lang, q: string) => at(lang, () => searchCardio(CARDIO_ROUTINES, q).length);
  assert.equal(n('ko', ''), CARDIO_ROUTINES.length);
  assert.equal(n('ko', '유산소'), CARDIO_ROUTINES.length);
  assert.ok(n('ko', '계단') > 0);
  assert.equal(n('en', 'cardio'), CARDIO_ROUTINES.length);
  assert.equal(n('ja', '有酸素'), CARDIO_ROUTINES.length);
  assert.equal(n('zh', '有氧'), CARDIO_ROUTINES.length);
  assert.ok(n('en', 'stair') > 0 && n('ja', 'トレッドミル') > 0 && n('zh', '爬楼机') > 0);
  assert.equal(n('ko', '삼두'), 0);
  assert.equal(n('en', 'triceps'), 0);
});
