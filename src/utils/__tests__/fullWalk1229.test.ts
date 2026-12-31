/** 처음부터 100%까지 걸어 본 뒤 고친 것(12/29) : 돈 이야기가 화면마다 같은 말인지, 끝난 프로젝트를 '멈춤'이라고 하지 않는지 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { movedOn } from '../../components/body/progress';
import { useLangStore } from '../../i18n';
import { deadlineLabel } from '../subNotice';

const read = (p: string) => readFileSync(p, 'utf8');
const sub = read('app/subscribe.tsx');

test('기간이 끝난 뒤 몸을 새로 계산했으면 끝난 프로젝트 대신 새 계산을 보인다', () => {
  const p = { analysisId: 'a1', startedAt: '2027-01-01T00:00:00.000Z' };
  const fresh = { id: 'a2', createdAt: '2028-01-05T00:00:00.000Z' };
  assert.equal(movedOn(p, true, fresh), true);
  assert.equal(movedOn(p, false, fresh), false, '진행 중이면 하던 프로젝트가 먼저');
  assert.equal(movedOn(p, true, { id: 'a1', createdAt: '2028-01-05T00:00:00.000Z' }), false);
  assert.equal(movedOn(p, true, { id: 'a0', createdAt: '2026-12-01T00:00:00.000Z' }), false, '프로젝트보다 먼저 한 계산');
  assert.equal(movedOn(p, true, null), false);
});

test("끝난 프로젝트에 '멈춤 · 이어서 하기'를 말하지 않는다 : 오늘 · 내 몸 · 체크인 · 구독", () => {
  assert.match(read('src/components/body/HomeHero.tsx'), /const stopped = !prog\.ended && /);
  assert.match(read('src/components/body/MyBodyCard.tsx'), /const stopped = !now\.ended && /);
  const c = read('app/project/checkin.tsx');
  assert.match(c, /\{!pro && !now\.ended \? \(\s+<View style=\{s\.paused\}>/);
  assert.match(c, /\{now\.ended \? \(\s+<View style=\{s\.next\}>/);
  assert.match(sub, /const nx = n\.ended \? nextCardOf\(/);
});

test('무료가 끝날 때 어떻게 되는지 알림 창과 구독 화면이 같은 말을 한다', () => {
  // 구글은 답이 없으면 끝낸다고 공식 문서에 있다. 애플은 묻는다는 것까지만 있어 거기까지만 말한다
  const say = "'그 전에 스토어가 물어봐요. 답하지 않으면 결제 없이 끝나요.' : '결제 전에 스토어가 계속할지 물어봐요.'";
  const note = read('src/components/OnceNote.tsx');
  assert.ok(sub.includes(say));
  assert.ok(note.includes(say));
  // '답하지 않으면 끝나요' 위에 '자동 결제'라고 쓰지 않는다 : 답한 사람만 결제된다는 말이 먼저다
  assert.match(sub, /playAsks \? t\(nextProduct\.yearly \? '계속 쓰겠다고 답하셨을 때만 /);
  assert.match(sub, /const playAsks = nextProduct\?\.currency === 'KRW' && sub\.source === 'android';/);
  assert.match(note, /price\?\.krw && mine\.source === 'android' \? t\(price\.yearly \? '계속 쓰겠다고 답하셨을 때만 /);
});

test('무료가 없는 사람에게는 오늘 결제된다고 버튼 아래에서 말한다(가격을 스토어에서 받았을 때만)', () => {
  assert.match(sub, /const priced = products\[0\] !== PRODUCTS\[0\];/);
  assert.equal(sub.split("t(priced ? '오늘 결제되고, 그 뒤 ").length - 1, 2);
});

test('이미 구독 중이던 스토어 계정이면 새로 시작했다고 하지 않는다', () => {
  assert.match(read('src/services/billingService.ts'), /const got = await attachExisting\(uid, want, undo\); opts\?\.onAttached\?\.\(\); return got;/);
  assert.match(sub, /\(next\) => \(attached\.current \? '이미 구독 중인 스토어 계정이라/);
});

test('돈을 내는 사람의 해지도 무료일 때와 같은 크기의 버튼이다', () => {
  assert.match(sub, /<CancelButton kind="paid" onPress=/);
  assert.match(read('src/components/CancelButton.tsx'), /minHeight: 64/);
});

test('AI 동의 창은 안 해도 된다는 말부터 한다(작은 화면에서 끝줄이 잘렸다)', () => {
  assert.match(read('src/services/aiConsent.ts'), /t\('동의하지 않아도 AI 없이 기본 구성으로 쓸 수 있어요\./);
});

test("'이제 다음 몸으로'가 보여 주는 몸과 누르면 나오는 목표 몸 4가지의 추천이 같다", () => {
  assert.match(read('src/components/body/NextBody.tsx'), /const rec = ok\.find\(\(c\) => c\.recommended && Math\.abs\(c\.end\.weightKg - w\) >= 2\);/);
  assert.match(read('app/project/index.tsx'), /sort\(\(x, y\) => Number\(!!y\.recommended\) - Number\(!!x\.recommended\)\)/);
});

test('영어로도 취소 마감 시각이 읽힌다', () => {
  const was = useLangStore.getState().lang;
  useLangStore.setState({ lang: 'en' });
  const s = deadlineLabel(new Date(2027, 0, 15, 9, 30)).replace(/\u202f/g, ' ');
  useLangStore.setState({ lang: was });
  assert.equal(s, 'Jan 15, 9:30 AM');
});
