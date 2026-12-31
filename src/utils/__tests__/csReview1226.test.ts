/**
 * 12/26 : 문의를 카카오톡 채널로 잇는 조건(supportWay) + 별점을 부탁하는 때(rateMoment).
 * 스토어 별점 창이 실제로 떴는지는 폰이 정해서 시험하지 않는다. '부를까'까지만 본다.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KAKAO_CHAT_URL, KAKAO_CS_ON, kakaoCsOpen } from '../supportWay';
import { LEGAL, LEGAL_NEXT_FROM } from '../../config/entitlements';
import { RATE_QUIET_MS, daysSinceFirst, prsBeaten, rateMoment, weekHitToday, type RateMoment } from '../rateMoment';

const src = (p: string) => readFileSync(p, 'utf8');

// ─── 문의 → 카카오톡 채널 ───────────────────────────────────────────────────
const JAN1 = Date.parse('2027-01-01T00:00:00+09:00');

test('카카오톡 문의: 방침에 공고한 날(2027-01-01 한국 시각)부터만 열린다', () => {
  assert.equal(LEGAL_NEXT_FROM, JAN1);
  assert.equal(kakaoCsOpen(JAN1 - 1, 'ko', true), false);
  assert.equal(kakaoCsOpen(JAN1, 'ko', true), true);
  assert.equal(kakaoCsOpen(NaN, 'ko', true), false);
});

test('카카오톡 문의: 한국어 화면에만, 영 · 일 · 중은 메일 그대로', () => {
  for (const lang of ['en', 'ja', 'zh']) assert.equal(kakaoCsOpen(JAN1 + 1, lang, true), false);
});

test('카카오톡 문의: 스위치가 꺼져 있으면 날짜가 지나도 안 열린다(채널 공개 · 채팅 켜기 전)', () => {
  assert.equal(kakaoCsOpen(JAN1 + 1, 'ko', false), false);
  // 채널이 비공개인 동안에는 꺼 둔다. 켤 때 이 줄도 같이 고친다
  assert.equal(KAKAO_CS_ON, false);
  assert.equal(kakaoCsOpen(JAN1 + 1, 'ko'), false);
});

test('카카오톡 문의: 주소는 우리 채널 채팅 하나, 뒤에 아무것도 붙이지 않는다', () => {
  assert.equal(KAKAO_CHAT_URL, 'https://pf.kakao.com/_QQlkX/chat');
  const contact = src('src/utils/contact.ts');
  assert.match(contact, /Linking\.openURL\(KAKAO_CHAT_URL\)/);
  assert.doesNotMatch(contact, /KAKAO_CHAT_URL\s*[+`$]/);
  // 스토어에 적은 지원 주소는 그대로
  assert.equal(LEGAL.support, 'mailto:militaryfriends.official@gmail.com');
});

test('카카오톡 문의: 열려 있어도 메일을 같이 고르게 하고, 닫혀 있으면 바로 메일', () => {
  const contact = src('src/utils/contact.ts');
  assert.match(contact, /if \(!kakaoCsNow\(\)\) \{ mailSupport\(subject, detail\); return; \}/);
  assert.match(contact, /text: '메일로 문의', onPress: \(\) => mailSupport\(subject, detail\)/);
  assert.match(contact, /text: '카카오톡으로 문의'/);
});

test('카카오톡 문의: 문의가 있던 자리는 모두 askSupport 를 지난다', () => {
  for (const p of ['app/auth/login.tsx', 'src/components/auth/SocialButtons.tsx', 'app/_layout.tsx', 'app/profile/settings.tsx']) {
    const s = src(p);
    assert.match(s, /askSupport\('밀리터리트래커/, p);
    assert.doesNotMatch(s, /mailSupport\(/, p);
  }
  // 설정의 문의 줄은 카카오톡이 열린 때에만 보인다(그 전에는 지금 화면 그대로)
  assert.match(src('app/profile/settings.tsx'), /\{kakaoCsNow\(\) \? \(\s*<PressableScale[^\n]*askSupport\('밀리터리트래커 문의'\)/);
});

// ─── 별점을 부탁하는 때 ─────────────────────────────────────────────────────
const good: RateMoment = {
  workouts: 3, saved: true, setsDone: 15, setsLeft: 0, prs: 0, weekHit: false, joinedDays: 5, sinceTroubleMs: null,
};
const at = (over: Partial<RateMoment>) => rateMoment({ ...good, ...over });

test('별점: 계획한 세트를 다 채운 세 번째 운동 뒤에 부른다', () => {
  assert.equal(at({}), 'full');
});

test('별점: 운동이 세 번이 안 되면 부르지 않는다', () => {
  assert.equal(at({ workouts: 2 }), null);
});

test('별점: 중간에 그만둔 날에는 부르지 않는다(8할 미만)', () => {
  assert.equal(at({ setsDone: 6, setsLeft: 9 }), null);
  assert.equal(at({ setsDone: 11, setsLeft: 4, prs: 2, weekHit: true }), null);
  // 8할을 넘겼어도 좋은 일이 없는 날은 다음 기회로
  assert.equal(at({ setsDone: 12, setsLeft: 3 }), null);
});

test('별점: 기록을 새로 세웠거나 이번 주 목표를 채운 날은 한두 세트 남겨도 부른다', () => {
  assert.equal(at({ setsDone: 12, setsLeft: 3, prs: 1 }), 'pr');
  assert.equal(at({ setsDone: 12, setsLeft: 3, weekHit: true }), 'week');
});

test('별점: 열 번째 운동부터는 8할만 채워도 부른다(완벽한 날만 기다리지 않게)', () => {
  assert.equal(at({ workouts: 9, setsDone: 12, setsLeft: 3 }), null);
  assert.equal(at({ workouts: 10, setsDone: 12, setsLeft: 3 }), 'steady');
});

test('별점: 기록이 서버에 못 올라간 날, 가입한 첫날, 너무 짧은 운동에는 부르지 않는다', () => {
  assert.equal(at({ saved: false }), null);
  assert.equal(at({ joinedDays: 0.4 }), null);
  assert.equal(at({ setsDone: 5 }), null);
  // 가입일을 모르면 막지 않는다
  assert.equal(at({ joinedDays: NaN }), 'full');
});

test('별점: 구독 화면이나 오류 화면을 본 지 10분 안에는 부르지 않는다', () => {
  assert.equal(at({ sinceTroubleMs: 0 }), null);
  assert.equal(at({ sinceTroubleMs: RATE_QUIET_MS - 1 }), null);
  assert.equal(at({ sinceTroubleMs: RATE_QUIET_MS }), 'full');
});

test('별점: 남긴 세트 수를 모르면 끝까지 했다고 치지 않는다', () => {
  assert.equal(at({ setsLeft: null }), null);
  assert.equal(at({ setsLeft: null, prs: 1 }), 'pr');
});

test('별점: 이번 주 계획한 날 수를 오늘 운동으로 막 채웠을 때만 주간 목표로 친다', () => {
  const week = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10'];
  assert.equal(weekHitToday(['2027-01-04', '2027-01-06', '2027-01-08'], week, 3, '2027-01-08'), true);
  assert.equal(weekHitToday(['2027-01-04', '2027-01-06'], week, 3, '2027-01-06'), false);
  // 지난주 운동은 세지 않는다, 같은 날 두 번은 하루
  assert.equal(weekHitToday(['2027-01-02', '2027-01-04', '2027-01-08', '2027-01-08'], week, 3, '2027-01-08'), false);
  // 이미 넘긴 주, 플랜이 없는 사람
  assert.equal(weekHitToday(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-08'], week, 3, '2027-01-08'), false);
  assert.equal(weekHitToday(['2027-01-08'], week, 0, '2027-01-08'), false);
});

test('별점: 처음 해 본 종목의 기록은 세지 않는다(가입 첫 주에 매일 걸리지 않게)', () => {
  const before = new Set(['bench', 'latpull']);
  assert.equal(prsBeaten(['bench', 'pecdeck', 'dips'], before), 1);
  assert.equal(prsBeaten(['pecdeck', 'dips'], before), 0);
  // 세 번째 운동, 전 종목이 처음, 3세트 남김: 기록으로 치지 않아 다음 기회로
  assert.equal(at({ setsDone: 12, setsLeft: 3, prs: prsBeaten(['pecdeck', 'dips'], before) }), null);
});

test('별점: 쓰기 시작한 날은 가입한 때와 첫 기록 중 이른 쪽', () => {
  const now = Date.parse('2027-01-10T09:00:00Z');
  assert.equal(daysSinceFirst(now, ['2027-01-10T08:00:00Z']) < 1, true);
  // 가입 칸이 빠져 '방금'으로 채워진 계정도 사흘 전 기록이 있으면 첫날이 아니다
  assert.equal(daysSinceFirst(now, ['2027-01-10T09:00:00Z', '2027-01-07T09:00:00Z', '2027-01-09T09:00:00Z']), 3);
  assert.equal(Number.isNaN(daysSinceFirst(now, [undefined, null, 'x'])), true);
});

test('별점: 스토어 별점 창만 부르고, 먼저 묻는 창과 보상은 넣지 않는다', () => {
  const rating = src('src/services/rating.ts');
  assert.match(rating, /if \(!rateMoment\(\{ \.\.\.m, sinceTroubleMs: troubleAt \? Date\.now\(\) - troubleAt : null \}\)\) return;/);
  assert.match(rating, /requestReview\(\)/);
  assert.doesNotMatch(rating, /showAlert|Alert\.alert|openURL/);
  // 좋은 때가 아니라 미룬 것은 '물어본 것'으로 적지 않는다: 적는 줄은 rateMoment 뒤에 있다
  assert.ok(rating.indexOf('rateMoment({') < rating.indexOf("answer: 'asked'"));
});

test('별점: 완료 화면을 닫을 때 그날의 결과를 넘기고, 구독 · 오류 화면은 표시해 둔다', () => {
  const sum = src('src/components/SessionSummary.tsx');
  assert.match(sum, /setsLeft: prev\.left \?\? null/);
  // 처음 해 본 종목의 기록은 세지 않고, 유산소만 적은 날은 운동 수에서 빼고, 경고가 떴던 날은 다시 올렸어도 미룬다
  assert.match(sum, /prs: prsBeaten\(prev\.prIds, new Set\(earlier\.flatMap/);
  assert.match(sum, /const earlier = st\.logs\.filter\(\(l\) => Date\.parse\(l\.createdAt\) < t0\);/);
  assert.match(sum, /workouts: lifted\.length/);
  assert.match(sum, /if \(summary\) \{ if \(!summary\.saved\) warned\.current = true; return; \}/);
  assert.match(sum, /if \(!prev\?\.saved \|\| hadWarn\) return;/);
  assert.match(src('src/components/SessionPlayer.tsx'), /left: \(session\?\.data \?\? \[\]\)\.reduce\(/);
  const layout = src('app/_layout.tsx');
  assert.match(layout, /if \(!pathname\.startsWith\('\/subscribe'\)\) return;\s+noteRatingTrouble\(\);\s+return noteRatingTrouble;/);
  assert.match(layout, /reportProblem\(error, 'screen'\); noteRatingTrouble\(\);/);
});

test('문의: 결제 · 복원에서 막힌 창에 문의 버튼이 있고, 코드를 잘못 넣은 창에는 없다(12/26 대표 "놓아")', () => {
  const sub = readFileSync('app/subscribe.tsx', 'utf8');
  assert.match(sub, /function stuck\(m: string\) \{\s+showAlert\('안내', m, \[\s+\{ text: '문의하기', onPress: \(\) => askSupport\('밀리터리트래커 결제 문의', m\) \},\s+\{ text: '확인' \},/);
  // 권하는 답(끝 버튼)은 확인이다. 문의는 옆에 조용히
  assert.match(sub, /if \(e instanceof PromoError\) \{ showAlert\('안내', e\.message\); return; \}\s+stuck\(e instanceof BillingUnavailable \? e\.message : fallback\);/);
  assert.match(sub, /\} else if \(none\) \{[^}]*stuck\(none\);/);
  // 주소에 붙이는 것은 없다: 문의 길은 askSupport 하나만 지난다
  assert.equal(/mailSupport|openKakaoChat|KAKAO_CHAT_URL/.test(sub), false);
});
