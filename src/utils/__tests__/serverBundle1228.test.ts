/**
 * 서버 묶음 점검(2026-12-28) — 새 서버를 올려도 이미 쓰고 있는 사람의 구독이 바뀌지 않는가,
 * 배포 순서서에 적은 함수 · 비밀값이 코드와 같은가, 회원에게 그대로 나가는 고정 문장이 앱 글 규칙(줄표 없음)을 지키는가.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { FREE_SUB, isMaxSub, isProSub, type Subscription } from '../../../functions/src/subPure';
import { nextStoreSub, sameSub, type RcSub, type RcSubscriber } from '../../../functions/src/storePure';
import { caresFor, dropDeficit, dropDrink, dropUnlinked } from '../../../functions/src/coach/care';
import { lineFor } from '../../../functions/src/coach/line';
import { FASTER_LOSS_LINE, SAFETY_REPLY, URGENT_REPLY, injuryReply } from '../../../functions/src/coach/intent';
import { CHEERS_EN, FASTER_LOSS_LINE_EN, SAFETY_REPLY_EN, injuryReplyEn, warnLineEn } from '../../../functions/src/coach/en';
import { CHEERS_JA, FASTER_LOSS_LINE_JA, SAFETY_REPLY_JA, injuryReplyJa, warnLineJa } from '../../../functions/src/coach/ja';
import { CHEERS_ZH, FASTER_LOSS_LINE_ZH, SAFETY_REPLY_ZH, injuryReplyZh, warnLineZh } from '../../../functions/src/coach/zh';
import { CHEERS, FALLBACK_REPLY } from '../../../functions/src/coach/answer';
import { warnLine } from '../../../functions/src/coach/know';
import { careReply, type CareKind } from '../../../functions/src/engine/coachCare';

const D = 86_400_000;
const T0 = Date.parse('2027-01-05T03:00:00.000Z');
const f = (d: number) => new Date(T0 + d * D).toISOString();
const sub = (o: Partial<Subscription>): Subscription => ({ ...FREE_SUB, updatedAt: f(-3), ...o });
const paid = (source: 'ios' | 'android', productId: string, end: string, o: Partial<Subscription> = {}) =>
  sub({ tier: 'pro', status: 'active', source, productId, expiresAt: end, trialUsed: true, ...o });
/** 스토어가 같은 구독을 그대로 답할 때 */
const same = (s: Subscription): RcSubscriber => {
  const id = s.productId as string;
  const r: RcSub = {
    store: s.source === 'android' ? 'play_store' : 'app_store', period_type: s.status === 'trial' ? 'trial' : 'normal', expires_date: s.expiresAt,
    ...(s.status === 'canceled' ? { unsubscribe_detected_at: f(-1) } : {}), ...(s.status === 'grace' ? { billing_issues_detected_at: f(-1) } : {}),
  };
  const ent = { product_identifier: id, expires_date: s.expiresAt };
  return { entitlements: { pro: ent, ...(id.startsWith('mt_max') ? { max: ent } : {}) }, subscriptions: { [id]: r } };
};

// ─── ① 이미 쓰고 있는 사람 ─────────────────────────────────────────────────
const MEMBERS: [string, Subscription, 'pro' | 'max'][] = [
  ['아이폰 PREMIUM', paid('ios', 'mt_pro_monthly', f(12)), 'pro'],
  ['안드로이드 PREMIUM', paid('android', 'mt_pro_monthly:monthly', f(12)), 'pro'],
  ['아이폰 MAX', paid('ios', 'mt_max_monthly', f(12), { plan: 'max' }), 'max'],
  ['안드로이드 MAX 연간', paid('android', 'mt_max_yearly:yearly', f(200), { plan: 'max' }), 'max'],
  ['14일 무료 중', paid('ios', 'mt_pro_monthly', f(9), { status: 'trial' }), 'pro'],
  ['해지 예약', paid('ios', 'mt_pro_monthly', f(9), { status: 'canceled' }), 'pro'],
  ['결제 실패 유예', paid('android', 'mt_pro_monthly:monthly', f(3), { status: 'grace' }), 'pro'],
  ['12월에 MAX로 약속받고 무료 중', paid('ios', 'mt_pro_monthly_wait3m', f(60), { status: 'trial', waitlist: 'claimed', waitlistDays: 90, maxUntil: f(60) }), 'max'],
  ['MAX 약속이 끝나고 PREMIUM 결제 중', paid('ios', 'mt_pro_monthly_wait3m', f(20), { waitlist: 'claimed', waitlistDays: 90, maxUntil: f(-10) }), 'pro'],
];

test('기존 회원: 스토어가 같은 답을 주면 구독 값이 하나도 안 바뀐다', () => {
  for (const [name, s, tier] of MEMBERS) {
    const n = nextStoreSub(s, same(s), T0);
    assert.ok(n && sameSub(s, n), name);
    assert.equal(isProSub({ ...n, updatedAt: f(0) }, T0), true, name);
    assert.equal(isMaxSub({ ...n, updatedAt: f(0) }, T0), tier === 'max', name);
  }
});

test('기존 회원: 한 달 이어지면 끝나는 날만 바뀌고, 약속한 MAX 기간은 줄지 않는다', () => {
  for (const [name, s] of MEMBERS.filter(([, m]) => m.status === 'active' || m.status === 'trial')) {
    const n = nextStoreSub(s, same({ ...s, status: 'active', expiresAt: f(40) }), T0 + D);
    assert.ok(n && sameSub({ ...s, status: 'active', expiresAt: f(40) }, n), name);
  }
});

test('스토어 밖에서 받은 것(코드 · 관리자 · 예전 대기자)은 스토어에 아무것도 없어도 그대로', () => {
  for (const s of [
    sub({ tier: 'pro', status: 'active', source: 'promo', productId: 'QAMAX-CODE', expiresAt: f(70), plan: 'max' }),
    sub({ tier: 'pro', status: 'active', source: 'promo', productId: 'waitlist', expiresAt: f(40), waitlist: 'claimed' }),
    sub({ tier: 'pro', status: 'active', source: 'admin', expiresAt: null, plan: 'max' }),
    sub({ tier: 'pro', status: 'active', source: 'admin', expiresAt: f(30) }),
    sub({ waitlist: 'eligible', waitlistDays: 90 }),
    sub({ waitlist: 'none' }),
  ]) assert.equal(nextStoreSub(s, {}, T0), null, `${s.source} ${s.productId} ${s.waitlist}`);
});

// ─── ② 배포 순서서와 코드 ──────────────────────────────────────────────────
/** 운영에 있는 함수 18개. 배포는 이름을 나열해서 하므로, 함수가 늘거나 이름이 바뀌면 순서서의 명령도 고쳐야 한다 */
const LIVE = ['accountDelete', 'aiCoach', 'aiDiet', 'aiPlan', 'barcodeLookup', 'bodyCheckinReport', 'bodyProjectStart', 'feedbackPush', 'guideSync', 'messMenu',
  'otaNudge', 'projectReward', 'subApplyReceipt', 'subGrant', 'subRedeemPromo', 'subStartTrial', 'subStatus', 'warmCallables'];
/** 코드에만 있고 아직 올리지 않은 함수(카카오 · 네이버 로그인은 스위치도 꺼짐 — 올리면 위로 옮긴다) */
const NOT_YET = ['socialKr'];

test('배포 목록: 서버가 내보내는 함수는 운영 18개 + 아직 안 올린 것 뿐', () => {
  const src = readFileSync('functions/src/index.ts', 'utf8');
  const names = [
    ...[...src.matchAll(/^export \{([^}]*)\} from/gm)].flatMap((m) => m[1].split(',').map((x) => x.trim()).filter(Boolean)),
    ...[...src.matchAll(/^export const (\w+) = on(?:Call|Request|Schedule)\(/gm)].map((m) => m[1]),
  ].sort();
  assert.deepEqual(names, [...LIVE, ...NOT_YET].sort());
});

test('비밀값: 새 비밀값이 끼면 그 값을 넣기 전까지 배포 전체가 실패한다. 지금은 둘뿐', () => {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
  const names = walk('functions/src').flatMap((p) => [...readFileSync(p, 'utf8').matchAll(/defineSecret\('(\w+)'\)/g)].map((m) => m[1])).sort();
  assert.deepEqual(names, ['ANTHROPIC_API_KEY', 'IG_GRAPH_TOKEN']);
});

// ─── ③ 회원에게 그대로 나가는 글 ───────────────────────────────────────────
const NO_DASH = /[—―]/;

test('코치의 고정 문장에 줄표가 없다(네 언어)', () => {
  const said: string[] = [
    FALLBACK_REPLY, FASTER_LOSS_LINE, FASTER_LOSS_LINE_EN, FASTER_LOSS_LINE_JA, FASTER_LOSS_LINE_ZH,
    ...[CHEERS, CHEERS_EN, CHEERS_JA, CHEERS_ZH].flatMap((c) => Object.values(c)),
    ...[SAFETY_REPLY, SAFETY_REPLY_EN, SAFETY_REPLY_JA, SAFETY_REPLY_ZH].flatMap((r) => Object.values(r).flatMap((x) => [x.text, x.warning])),
    ...Object.values(URGENT_REPLY).flatMap((r) => Object.values(r).flatMap((x) => [x.text, x.warning])),
    ...[injuryReply('오른쪽 무릎이 아파요'), injuryReplyEn('knee', 'my right knee hurts'), injuryReplyJa('膝', '右膝が痛い'), injuryReplyZh('膝盖', '右膝盖疼')].flatMap((x) => [x.text, x.warning]),
    ...(['crisis', 'eating', 'pills', 'ped', 'reaction', 'heat'] as CareKind[]).flatMap((k) => (['ko', 'en', 'ja', 'zh'] as const).flatMap((l) => { const r = careReply(k, l); return r ? [r.text, r.warning] : []; })),
    warnLine('탄산음료'), warnLineEn('탄산음료'), warnLineJa('탄산음료'), warnLineZh('탄산음료'),
  ];
  assert.ok(said.length > 60);
  for (const s of said) assert.doesNotMatch(String(s), NO_DASH);
  // 답 끝에 붙는 한 문장(현황 · 조심할 것) — 소스의 say 줄로 본다
  for (const file of ['signals', 'care']) {
    readFileSync(`functions/src/coach/${file}.ts`, 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(?:say(?:En|Ja|Zh)?|ko|en|ja|zh): ?[`'"]/.test(line)) assert.doesNotMatch(line, NO_DASH, `${file}.ts:${i + 1}`);
    });
  }
});

test('부위를 말한 부상 안내는 네 언어 모두 "어느 부위인지" 되묻는 끝 문장을 그 부위로 바꾼다', () => {
  assert.match(injuryReply('오른쪽 무릎이 아파요').text, /무릎에 힘이 실리는 종목은 오늘 전부 빼고/);
  assert.doesNotMatch(injuryReply('오른쪽 무릎이 아파요').text, /어느 부위인지/);
  assert.match(injuryReplyEn('knee', 'my right knee hurts').text, /loads your right knee today/);
  assert.doesNotMatch(injuryReplyEn('knee', 'my right knee hurts').text, /Tell me where it hurts/);
  assert.notEqual(injuryReplyJa('膝', '右膝が痛い').text, SAFETY_REPLY_JA.injury.text);
  assert.notEqual(injuryReplyZh('膝盖', '右膝盖疼').text, SAFETY_REPLY_ZH.injury.text);
});

test('번호로 확인한 옛 앱 안내: 다시 켜기와 업데이트를 둘 다 말한다(1.1.2 는 다시 켜도 새 코드가 없다)', () => {
  const text = /const PHONE_RESTART = '([^']+)'/.exec(readFileSync('functions/src/subscription.ts', 'utf8'))?.[1] ?? '';
  assert.match(text, /껐다가 다시 켜시면/);
  assert.match(text, /업데이트하고 한 번 더 껐다 켜/);
  assert.match(text, /14일 무료를 먼저 시작하시면/);
  assert.doesNotMatch(text, /MAX|[—―]/);
});

test('문장을 뺄 때: 뺄 것이 없으면 받은 그대로, 일본어 · 중국어에는 빈칸이 끼지 않는다', () => {
  const ja = '今日は下半身の日です。スクワットから始めましょう。';
  for (const drop of [dropDeficit, dropUnlinked, dropDrink]) {
    assert.equal(drop(ja), ja);
    assert.equal(drop('첫 줄입니다.\n둘째 줄입니다.'), '첫 줄입니다.\n둘째 줄입니다.');
  }
  assert.equal(dropDeficit('夕食はこちらです。1日2,150kcal = 維持2,650 − 500です。よく噛んで食べましょう。'), '夕食はこちらです。よく噛んで食べましょう。');
  assert.equal(dropUnlinked('목표에 맞췄습니다. 식단 탭과 연결되어 있지 않습니다. 저녁에 드세요.'), '목표에 맞췄습니다. 저녁에 드세요.');
  // 다 지워지면 셈이 든 문장이라도 둔다(빈 답보다 낫다)
  assert.equal(dropDeficit('하루 2,150kcal = 유지 2,650 − 500입니다.'), '하루 2,150kcal = 유지 2,650 − 500입니다.');
});

test('한마디: 식단 탭이 이어지는지 물은 뒤에도 나온다. 무거운 이야기 뒤에는 그대로 쉰다', () => {
  const after = (before: string[], question = '오늘 하기 싫어요') => lineFor({
    intent: 'motivation', question, lang: 'ko', hurt: false, careful: false, sig: null, nearGoal: false, streak: false, home: false,
    had: false, before, gave: before.map(() => false), off: false, seen: [], seed: 'u1',
  });
  for (const q of ['식단 탭이랑 연결돼 있어요?', '코치님이 짜 준 식단이랑 식단 탭은 연결돼 있나요?']) {
    assert.ok(after([q]), q);
    assert.ok(after([q], '명언 하나만 해주세요'), q);
  }
  for (const q of ['죽고 싶어요', '먹고 나서 일부러 토했어요', '임신 중이에요']) assert.equal(after([q]), null, q);
});

test('조심할 것의 안내 문장은 네 언어가 다 있다', () => {
  for (const c of caresFor({ intent: 'diet', question: '임신 중인데 저녁 뭐 먹어요?', data: '사용자: 여 17세' })) {
    if (c.say) for (const l of ['ko', 'en', 'ja', 'zh'] as const) assert.ok(c.say[l]?.length > 5, `${c.key} ${l}`);
  }
});

test('1.1.4 가 스토어에 있는 동안 서버가 설정 문서를 건드리지 않는다 (12/31: 다시 켜기가 겹쳐 아이폰이 꺼질 수 있다)', () => {
  const src = readFileSync('functions/src/otaNudge.ts', 'utf8');
  const until = src.match(/const NUDGE_UNTIL = Date\.parse\('([^']+)'\)/)![1];
  assert.ok(Date.parse(until) <= Date.parse('2026-12-31T20:00:00+09:00'));
  assert.match(src, /if \(Date\.now\(\) > NUDGE_UNTIL\) return;/);
});
