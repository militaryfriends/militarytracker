/**
 * 첫 결제 수단 등록(12/25 대표: "기분이 절대 나쁜 방식으로 가면 안돼 불편하시면 바로 취소버튼 있다는 식으로") ·
 * 무료 체험은 프리미엄에만(12/25 대표). 글로 한 약속이 화면에 실제로 있는지까지 본다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import { PRODUCTS, YEARLY_PRODUCTS, isMaxProduct, premiumTrialOf, type SubProduct } from '../../config/entitlements';

const read = (p: string) => readFileSync(p, 'utf8');
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  if (statSync(p).isDirectory()) return n === '__tests__' || n === 'i18n' ? [] : files(p);
  return /\.tsx?$/.test(n) ? [p] : [];
});
const ALL = [...files('app'), ...files('src')].map((p) => ({ p, s: read(p) }));
const sentences = (re: RegExp) => ALL.flatMap(({ p, s }) => [...s.matchAll(/'([^'\n]*[가-힣][^'\n]*)'|>([^<>{}\n]*[가-힣][^<>{}\n]*)</g)]
  .map((m) => m[1] ?? m[2]).filter((x) => re.test(x)).map((x) => ({ p, x })));
const DICT = Object.fromEntries(['en', 'ja', 'zh'].map((l) => [l, JSON.parse(read(`src/i18n/${l}/ui.json`)) as Record<string, string>]));
const sub = read('app/subscribe.tsx');

test('카드 등록을 권하는 글은 모두 오늘 0원 · 취소할 수 있음을 같이 말한다', () => {
  const ask = sentences(/결제 수단만 등록하시면/);
  assert.ok(ask.length >= 6, `자리 ${ask.length}`);
  for (const { p, x } of ask) {
    assert.match(x, /0원/, `${p}: ${x}`);
    assert.match(x, /취소/, `${p}: ${x}`);
  }
  assert.deepEqual(sentences(/무료로 지급됩니다/), []);
});

test('약속한 [취소하기]는 무료 기간 화면 맨 위 상자에 진짜 버튼으로 있고, 스토어 구독 화면을 연다', () => {
  const at = sub.indexOf('manageUrl && inTrial && !isAdmin ? (');
  assert.ok(at > 0);
  const box = sub.slice(at, at + 700);
  assert.match(box, /<PressableScale style=\{s\.cancelBtn\} onPress=\{\(\) => openManageSubscription\(manageUrl\)\} accessibilityRole="button">/);
  assert.match(box, /<Text style=\{s\.cancelTxt\}>취소하기<\/Text>/);
  assert.ok(at < sub.indexOf('s.wlBox}') && at < sub.indexOf('s.pitch}') && at < sub.indexOf('<PlanTable products'));
  // 해지했으면 더 결제되지 않는다고 바로 말해 준다
  assert.match(sub, /sub\.status === 'canceled' && \(\s*<Text style=\{s\.activeLine\}>더 결제되지 않아요\./);
});

test('글 속 버튼 이름과 실제 버튼 이름이 네 언어 모두 같다', () => {
  const keys = [...new Set(sentences(/\[취소하기\]/).map((k) => k.x))];
  assert.ok(keys.length >= 4, `글 ${keys.length}`);
  for (const [l, d] of Object.entries(DICT)) {
    const name = d['취소하기'];
    assert.ok(name, l);
    for (const k of keys) assert.ok(d[k]?.includes(`[${name}]`), `${l}: ${k} → ${d[k]}`);
  }
});

test('무료 뒤 요금 글: 얼마가 언제부터인지와, 언제까지 취소하면 되는지(애플은 끝나기 24시간 전)', () => {
  const notes = sentences(/무료 뒤 .*자동 결제/);
  assert.equal(notes.length, 3);
  for (const { x } of notes) assert.match(x, /\{price\} 자동 결제 · 끝나기 하루 전까지 취소하시면 결제되지 않아요/);
});

test('오늘 0원이라는 말은 스토어가 이 사람에게 무료를 준다고 했을 때만 버튼 아래 나온다', () => {
  assert.match(sub, /\{storeTrial \? <Text style=\{s\.ease\}>오늘은 0원이에요\./);
});

test('무료 체험 일수를 말하는 글에는 프리미엄이라는 이름이 붙는다 — 맥스도 무료로 읽히지 않게', () => {
  const goal = read('app/project/index.tsx');
  assert.match(goal, /tx\('프리미엄 \{TRIAL_DAYS\}일 무료 체험 후 월 \{replace\}원'/);
  for (const { p, x } of sentences(/\{TRIAL_DAYS\}일 무료 체험 후/)) assert.match(x, /^프리미엄 /, `${p}: ${x}`);
  assert.deepEqual(sentences(/무료 체험으로 모든 기능/), []);
  const terms = read('public/terms.html');
  assert.match(terms, /무료 체험은 프리미엄 구독\(월간 · 연간\)에만 있고 맥스 구독에는 없으며/);
  assert.match(terms, /무료 체험 중에 맥스 구독으로 바꾸면 남은 체험 기간은 끝나고/);
});

test('맥스를 고르면 체험이 달린 프리미엄을 알려 준다 — 같은 결제 주기 먼저, 없는 무료는 말하지 않는다', () => {
  const all: SubProduct[] = [...PRODUCTS, ...YEARLY_PRODUCTS];
  const withTrial = (ids: string[]) => all.map((p) => (ids.includes(p.id) ? { ...p, trial: '14일' } : { ...p }));
  const by = (l: SubProduct[], id: string) => l.find((p) => p.id === id)!;
  const both = withTrial(['mt_pro_monthly', 'mt_pro_yearly']);
  assert.equal(premiumTrialOf(both, by(both, 'mt_max_yearly'))?.id, 'mt_pro_yearly');
  assert.equal(premiumTrialOf(both, by(both, 'mt_max_monthly'))?.id, 'mt_pro_monthly');
  // 월간에만 달렸으면 연간 맥스에서도 월간 프리미엄으로
  const m = withTrial(['mt_pro_monthly']);
  assert.equal(premiumTrialOf(m, by(m, 'mt_max_yearly'))?.id, 'mt_pro_monthly');
  // 프리미엄을 골랐거나 · 스토어가 체험을 안 주는 사람 · 아직 못 사는 상품
  assert.equal(premiumTrialOf(both, by(both, 'mt_pro_yearly')), undefined);
  assert.equal(premiumTrialOf(all, by(all, 'mt_max_yearly')), undefined);
  const off = both.map((p) => (isMaxProduct(p.id) ? p : { ...p, unavailable: true }));
  assert.equal(premiumTrialOf(off, by(off, 'mt_max_yearly')), undefined);
});
