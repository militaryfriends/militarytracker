/** 12/23 대표 지시 — 정가 줄 긋기 · 진동 기본 끔 · 줄임말 '밀터프' · AI 동의 글(12/25 되돌림) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { PRODUCTS } from '../../config/entitlements';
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

test('가격은 9,900원으로 고정 — 오른다는 말을 어디에도 하지 않는다(2027-01-03 대표)', () => {
  assert.equal(PRODUCTS.find((p) => p.id === 'mt_pro_monthly')!.price, '₩9,900');
  for (const f of ['app/subscribe.tsx', 'app/project/index.tsx', 'src/components/OnceNote.tsx', 'src/components/LeaveSheet.tsx', 'src/config/entitlements.ts']) {
    const src = readFileSync(f, 'utf8');
    assert.ok(!/12,900|출시가|priceRise|keepPrice|line-through/.test(src), f);
  }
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

test('AI 동의 — 무엇을 누구에게 보내는지 묻기 전에 밝힌다. 회사 이름은 동의를 받는 곳에만(애플 5.1.2(i), 12/31 심사 점검)', () => {
  const meal = readFileSync(join('src', 'services', 'mealService.ts'), 'utf8');
  assert.match(aiConsentTextSrc(), /외부 AI 서비스\(Anthropic, 미국\)로 전송됩니다/);
  assert.match(aiConsentTextSrc(), /개인정보처리방침 3절/);
  // 식단 합계는 설정 스위치를 켜는 것이 곧 동의라, 코치 탭 카드와 같은 문장을 쓴다
  for (const f of [join('app', 'tabs', 'coach.tsx'), join('app', 'profile', 'settings.tsx')]) assert.match(readFileSync(f, 'utf8'), /이 합계는 외부 AI 서비스\(Anthropic, 미국\)로 보내고/, f);
  assert.equal(meal.match(/사진이 외부 AI 서비스\(Anthropic, 미국\)로 전송되어/g)?.length, 2);
  for (const l of ['en', 'ja', 'zh']) {
    const d = JSON.parse(readFileSync(join('src', 'i18n', l, 'ui.json'), 'utf8')) as Record<string, string>;
    const rows = Object.entries(d).filter(([k]) => /외부 AI 서비스/.test(k));
    // 동의를 받는 네 곳(AI 동의 창 · 음식 사진 · 영양성분표 사진 · 식단 합계)만 남긴다. 동의가 아닌 안내 세 곳에서는 뺐다(12/25 대표: 우리 것이 앞에 오게)
    assert.ok(rows.length >= 4, l);
    for (const [k, v] of rows) assert.ok(k.includes('(Anthropic, 미국)') && /Anthropic/.test(v), `${l}: ${k.slice(0, 40)}`);
  }
  assert.match(readFileSync(join('public', 'privacy.html'), 'utf8'), /Anthropic, PBC/);
});
