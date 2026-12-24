/**
 * 중국어(간체, 12/23) — 사전 · 패턴 · 끼워 쓰는 자리가 앱이 쓰는 길(t · tr · plural)로 제대로 나오는지.
 * 사전 전체 검사(빠짐 · 자리 · 금지어 · 한글 남음)는 npm run i18n:check.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGS, LANG_NAME, isLang, locale, plural, t, tr, useLangStore } from '../../i18n';
import { COPY } from '../../components/intro/timeline';
import { FOCUS_ROUTINES } from '../../data/routines';
import { ROM_NOTE } from '../../data/coaching';

const withZh = (run: () => void) => {
  const prev = useLangStore.getState().lang;
  useLangStore.setState({ lang: 'zh' });
  try { run(); } finally { useLangStore.setState({ lang: prev }); }
};

test('중국어가 언어 목록에 있다 — 이름은 그 언어로, 날짜 · 숫자는 zh-Hans-CN(안드로이드가 zh-CN 을 못 알아듣는다)', () => {
  assert.ok(LANGS.includes('zh'));
  assert.equal(LANG_NAME.zh, '简体中文');
  assert.ok(isLang('zh'));
  withZh(() => assert.equal(locale(), 'zh-Hans-CN'));
});

test('언어를 바꾸면 앱을 껐다 켜지 않아도 바뀐다 — 루틴 부제 · 수행 원칙', () => {
  const r = FOCUS_ROUTINES.find((x) => x.days.length === 1)!;
  const n = r.days[0].exIds.length;
  const ko = r.subtitle;
  assert.equal(ko, `${n}동작 · 주 1~2회`);
  withZh(() => {
    assert.notEqual(r.subtitle, ko);
    assert.ok(!/[가-힣]/.test(r.subtitle) && !/[가-힣]/.test(tr(ROM_NOTE)), `${r.subtitle} / ${tr(ROM_NOTE)}`);
  });
  assert.equal(r.subtitle, ko);
  assert.equal(tr(ROM_NOTE), ROM_NOTE);
});

test('탭 · 목표 이름 — 용어집 그대로', () => withZh(() => {
  assert.equal(tr('오늘'), '今天');
  assert.equal(tr('코치'), '教练');
  assert.equal(tr('식단'), '饮食');
  assert.equal(tr('내 몸'), '我的身体');
  assert.equal(tr('최대 감량'), '最大减脂');
  assert.equal(tr('근육 유지 감량'), '保肌减脂');
  assert.equal(tr('린매스업'), '精益增肌');
  assert.equal(tr('벌크업'), '增重增肌');
}));

test('요일 — 한 글자 + 끼워 쓰는 문장이 周 를 두 번 쓰지 않는다', () => withZh(() => {
  assert.equal(tr('월'), '一');
  assert.equal(tr('일'), '日');
  assert.equal(t('{WEEK_LABEL}요일 운동', { WEEK_LABEL: '월' }), '周一训练');
  assert.equal(t('{WEEK_LABEL}요일 운동', { WEEK_LABEL: '일' }), '周日训练');
}));

test('엔진이 만든 문장(패턴) — 프로젝트 카드 이름 · 설명', () => withZh(() => {
  assert.equal(tr('감량 3개월 → 고정 3개월'), '减脂3个月 → 巩固3个月');
  assert.equal(tr('최대 감량 도전'), '挑战最大减脂');
  assert.equal(tr('린매스업 완성'), '精益增肌 · 完成');
  assert.equal(tr('6개월에 +2.4kg 정도예요. 체중 변화는 작아요'), '6个月大约+2.4kg。体重变化不大');
  // 이어 붙인 글자는 조각마다
  assert.equal(tr('가슴 · 등'), '胸 · 背');
}));

test('단복수 없는 언어 — 한국어 문장을 사전에서 찾는다(영어 one/many 를 쓰지 않는다)', () => withZh(() => {
  const out = plural('{n}일', '{n} day', '{n} days', 3);
  assert.equal(out, '3天');
  // 순서를 세는 말은 그 뜻대로 — '{n}세트' 는 '몇 번째 세트'(영어 Set {n})
  assert.equal(t('{n}세트', { n: 3 }), '第3组');
}));

test('끼워 넣는 자리는 영어 사전과 같다 — 영어가 뺀 한국어 조사 자리({v} · {eun} …)는 중국어에서도 뺀다(앱이 한국어 조사를 채워 넣는다)', () => {
  const ph = (x: string) => (x.match(/\{\w+\}/g) ?? []).sort().join(' ');
  for (const f of ['ui', 'data', 'form']) {
    const zh = JSON.parse(readFileSync(`src/i18n/zh/${f}.json`, 'utf8')) as Record<string, string>;
    const en = JSON.parse(readFileSync(`src/i18n/en/${f}.json`, 'utf8')) as Record<string, string>;
    assert.deepEqual(Object.keys(zh), Object.keys(en), f);
    for (const [k, v] of Object.entries(zh)) assert.equal(ph(v), ph(en[k]), k);
  }
});

test('언어 고르기 · 인트로 문구에 중국어가 있다', () => {
  assert.equal(COPY.zh.skip, '跳过');
  assert.equal(COPY.zh.base.lines.flat().filter((x) => x.red).length, 1);
  assert.equal(COPY.zh.ny.lines.flat().filter((x) => x.red).length, 1);
  assert.match(readFileSync('app/language.tsx', 'utf8'), /zh: \{ title: '请选择语言'/);
});
