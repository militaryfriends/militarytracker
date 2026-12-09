/**
 * 일본어(2026-12-09) — 사전 짝 · 패턴 · 이어 붙인 메뉴 · 한국 시장 판정 · 일본어 알레르기
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isKoreaMarket, LANGS, LANG_NAME, t, tr, useLangStore } from '../../i18n';
import { EN } from '../../i18n/en';
import { JA } from '../../i18n/ja';
import { allergyRegex } from '../allergy';

const withLang = (lang: 'ko' | 'en' | 'ja', fn: () => void) => {
  const prev = useLangStore.getState().lang;
  useLangStore.setState({ lang });
  try { fn(); } finally { useLangStore.setState({ lang: prev }); }
};

test('일본어 사전은 영어 사전과 열쇠가 같고, 빈 값 · 금지어가 없다', () => {
  assert.ok(LANGS.includes('ja'));
  assert.equal(LANG_NAME.ja, '日本語');
  const missing = Object.keys(EN).filter((k) => !JA[k]?.trim());
  assert.deepEqual(missing, []);
  assert.equal(Object.keys(JA).length, Object.keys(EN).length);
  const bad = Object.entries(JA).filter(([, v]) => /分析|スキャン|解析/.test(v));
  assert.deepEqual(bad, []);
});

test('일본어 — 사전 · 값 끼우기 · 엔진 패턴 · 이어 붙인 메뉴', () => {
  withLang('ja', () => {
    assert.equal(tr('설정'), '設定');
    assert.equal(tr('감량 3개월'), '減量3か月');
    assert.equal(tr('최대 감량 도전'), '最大減量に挑戦');
    assert.equal(tr('밥 + 구운 생선'), 'ごはん + 焼き魚');
    assert.ok(!/[가-힣]/.test(t('하루 {n}kcal · 단백질 {protein}g', { n: '2,000', protein: 120 })));
  });
  withLang('ko', () => assert.equal(tr('설정'), '설정'));
});

test('한국 편의점 · 한국 전용 메뉴는 한국어에서만', () => {
  assert.equal(isKoreaMarket('ko'), true);
  assert.equal(isKoreaMarket('en'), false);
  assert.equal(isKoreaMarket('ja'), false);
});

test('알레르기 — 일본어로 적어도, 한국어 칩이어도 일본어 메뉴를 거른다', () => {
  const ja = allergyRegex('乳製品、卵');
  assert.ok(ja && ja.test('ギリシャヨーグルト') && ja.test('ゆで卵2個') && !ja.test('鶏むね肉のグリル'));
  const ko = allergyRegex('유제품');
  assert.ok(ko && ko.test('チーズ') && ko.test('그릭요거트'));
  const beef = allergyRegex('牛肉');
  assert.ok(beef && beef.test('牛肉のグリル') && !beef.test('牛乳'));
  assert.equal(allergyRegex('なし'), null);
});
