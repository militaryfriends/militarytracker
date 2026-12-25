/** 12/23 대표 지시 — 정가 줄 긋기 · 진동 기본 끔 · 줄임말 '밀터프' · AI 동의 글(12/25 되돌림) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS, YEARLY_PRODUCTS, listPriceOf } from '../../config/entitlements';
import { hapticsOnFromSaved } from '../../ui/hapticsPref';

/** 주석(개발 메모)을 뺀 코드 줄에 word 가 있는 곳 — 화면에 나올 수 있는 글자만 본다 */
function linesWith(files: string[], word: string): string[] {
  const bad: string[] = [];
  for (const f of files) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (!line.includes(word)) return;
      const code = line.replace(/\/\/.*$/, '').replace(/\/\*.*?\*\//g, '');
      if (/^\s*(\*|\/\*)/.test(line) || !code.includes(word)) return;
      bad.push(`${f}:${i + 1}`);
    });
  }
  return bad;
}
const aiConsentTextSrc = () => readFileSync(join('src', 'services', 'aiConsent.ts'), 'utf8');

test('정가 줄 긋기 — 월간 프리미엄만 12,900 → 9,900, 결제 금액은 그대로', () => {
  const prem = PRODUCTS.find((p) => p.id === 'mt_pro_monthly')!;
  assert.equal(prem.amount, 9900);
  assert.equal(prem.price, '₩9,900');
  assert.equal(listPriceOf(prem), '12,900');
  for (const p of [...PRODUCTS, ...YEARLY_PRODUCTS]) if (p.id !== 'mt_pro_monthly') assert.equal(listPriceOf(p), null, p.id);
});

test('정가 줄 긋기 — 스토어가 다른 통화나 정가 이상을 주면 긋지 않는다', () => {
  assert.equal(listPriceOf({ amount: 7.99, currency: 'USD', listAmount: 12900 }), null);
  assert.equal(listPriceOf({ amount: 12900, currency: 'KRW', listAmount: 12900 }), null);
  assert.equal(listPriceOf({ amount: 14900, currency: 'KRW', listAmount: 12900 }), null);
  assert.equal(listPriceOf({ amount: 9900, currency: 'KRW' }), null);
  assert.equal(listPriceOf({ amount: 990000, currency: 'KRW', listAmount: 1290000 }), '1,290,000');
});

test('누를 때 진동 — 고른 적 없으면 끔, 켠 사람만 켬', () => {
  for (const v of [null, undefined, '', 'true', 1]) assert.equal(hapticsOnFromSaved(v), false, String(v));
  assert.equal(hapticsOnFromSaved('on'), true);
  assert.equal(hapticsOnFromSaved('off'), false);
});

test("줄임말 — 화면 글자 · 번역 사전 · 코치 문구에 '밀프'가 없다(종목 별명 '밀프 = 밀리터리프레스'만 예외)", () => {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) { if (n !== 'node_modules' && n !== '__tests__' && n !== 'lib') walk(p); } else if (/\.(tsx?|json)$/.test(n)) files.push(p);
    }
  };
  ['app', 'src', join('functions', 'src')].forEach(walk);
  assert.deepEqual(linesWith(files, '밀프').filter((l) => !/exerciseAlias/.test(l)), []);
});

test('AI 동의 — 무엇을 · 누구에게 보내는지 묻기 전에 밝힌다(Apple 5.1.2(i), 12/25 심사 점검에서 되돌림)', () => {
  const meal = readFileSync(join('src', 'services', 'mealService.ts'), 'utf8');
  assert.match(aiConsentTextSrc(), /외부 AI 서비스 Anthropic\(미국\)으로 전송됩니다/);
  assert.match(aiConsentTextSrc(), /개인정보처리방침 3절/);
  assert.equal(meal.match(/사진이 외부 AI 서비스 Anthropic\(미국\)으로 전송되어/g)?.length, 2);
  for (const l of ['en', 'ja', 'zh']) {
    const d = JSON.parse(readFileSync(join('src', 'i18n', l, 'ui.json'), 'utf8')) as Record<string, string>;
    const rows = Object.entries(d).filter(([k]) => /외부 AI 서비스/.test(k));
    assert.ok(rows.length >= 7, l);
    for (const [k, v] of rows) assert.ok(k.includes('Anthropic') && v.includes('Anthropic'), `${l}: ${k.slice(0, 40)}`);
  }
  assert.match(readFileSync(join('public', 'privacy.html'), 'utf8'), /Anthropic, PBC/);
});
