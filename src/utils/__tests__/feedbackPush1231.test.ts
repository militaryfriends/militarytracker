/** 12/31 : 새 의견이 오면 관리자 폰에 알림 + 방금 보던 화면이 의견에 저절로 붙기 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deadAt, fcmData, feedbackMsg, isFcmToken, isPushToken } from '../../../functions/src/feedbackPushPure';
import { pushDocId } from '../pushAddress';

const src = (p: string) => readFileSync(p, 'utf8');
const TOKEN = 'ExponentPushToken[abcDEF_123-xyz]';

test('푸시 주소: 앱과 서버가 같은 모양만 받고, 문서 이름은 괄호 안 글자', () => {
  assert.equal(pushDocId(TOKEN), 'abcDEF_123-xyz');
  for (const bad of ['', 'abc', 'ExponentPushToken[]', 'ExponentPushToken[a/b/c/d/e/f]', `${TOKEN} `]) {
    assert.equal(pushDocId(bad), null, bad);
    assert.equal(isPushToken(bad), false, bad);
  }
  assert.equal(isPushToken(TOKEN), true);
});

test('안드로이드(구글) 주소도 앱과 서버가 같은 모양만 받는다', () => {
  const fcm = `cXyZ_12-abcdEFGH345678:${'APA91b'.padEnd(140, 'x')}`;
  assert.equal(isFcmToken(fcm), true);
  assert.equal(pushDocId(fcm), 'cXyZ_12-abcdEFGH345678');
  assert.equal(isPushToken(fcm), false);
  assert.equal(isFcmToken(TOKEN), false);
  for (const bad of ['abc:def', `${'a'.repeat(22)}:short`, `a/b${'c'.repeat(20)}:${'x'.repeat(140)}`]) assert.equal(pushDocId(bad), null, bad);
});

test('안드로이드로 보내는 칸은 앱의 알림 부품이 읽는 이름이고, 누를 화면이 들어 있다', () => {
  const d = fcmData(feedbackMsg(TOKEN, 'id1', { kind: 'bug', where: 'home', photos: 1 }));
  const kt = src('node_modules/expo-notifications/android/src/main/java/expo/modules/notifications/notifications/model/NotificationData.kt');
  for (const k of ['title', 'message', 'body']) { assert.ok(d[k], k); assert.ok(kt.includes(`data["${k}"]`), k); }
  assert.equal((JSON.parse(d.body) as { url: string }).url, '/profile/feedback-admin');
  assert.ok(Object.values(d).every((v) => typeof v === 'string'));
});

test('알림에는 회원이 쓴 글 · 이름 · 메일이 들어가지 않는다', () => {
  const f = { kind: 'bug', where: 'home', photos: 1, text: '무릎이 아파요', name: '홍길동', email: 'a@b.c' };
  const m = feedbackMsg(TOKEN, 'id1', f);
  assert.equal(m.title, '새 의견이 왔어요 (오류)');
  assert.equal(m.body, '오늘 탭에서 보냄 · 사진 1장');
  assert.doesNotMatch(JSON.stringify(m), /무릎|홍길동|a@b\.c/);
});

test('모르는 종류 · 화면이 와도 빈 알림이 되지 않는다', () => {
  const m = feedbackMsg(TOKEN, 'id1', { kind: 'x', where: '<b>', photos: 'many' });
  assert.equal(m.title, '새 의견이 왔어요 (기타)');
  assert.equal(m.body, '눌러서 읽기');
});

test('알림을 누르면 열리는 화면이 앱이 허락한 화면이다', () => {
  const { url } = feedbackMsg(TOKEN, 'id1', {}).data;
  const routes = /const TAP_ROUTES = \[([^\]]+)\]/.exec(src('src/services/reminders.ts'))?.[1] ?? '';
  assert.ok(routes.includes(`'${url}'`));
  assert.ok(src('src/services/reminders.ts').includes(`CH_REMIND = '${feedbackMsg(TOKEN, 'i', {}).channelId}'`));
});

test('끊긴 폰의 주소만 지운다', () => {
  assert.deepEqual(deadAt({ data: [
    { status: 'ok' }, { status: 'error', details: { error: 'DeviceNotRegistered' } }, { status: 'error', details: { error: 'MessageRateExceeded' } },
  ] }), [1]);
  for (const odd of [null, {}, { data: 'x' }, { errors: [] }]) assert.deepEqual(deadAt(odd), []);
});

test('서버: 의견 문서가 생길 때 돌고, 지금도 관리자인 계정의 폰에만 보낸다', () => {
  const s = src('functions/src/feedbackPush.ts');
  assert.match(s, /document: 'feedback\/\{id\}'/);
  assert.match(s, /\(await loadAccount\(u\)\)\.isAdmin/);
  assert.match(src('functions/src/index.ts'), /export \{ feedbackPush \} from '\.\/feedbackPush';/);
});

test('안드로이드는 부품이 든 빌드에서만 주소를 묻는다(없는 빌드에서 부르면 오류)', () => {
  assert.match(src('src/services/reminders.ts'), /Platform\.OS === 'android' && !hasNativePart\('androidPush'\)/);
});

test('권한 창은 스위치를 직접 켤 때만 뜬다', () => {
  const s = src('src/services/feedbackPush.ts');
  assert.match(s, /register\(uid, false\)/);
  assert.equal((s.match(/register\(uid, true\)/g) ?? []).length, 1);
});

// ─── 방금 보던 화면 ─────────────────────────────────────────────────────────
/** feedbackShot 의 openWithShot 만 꺼내 돌린다(앱 부품을 부르지 않게) */
function shotBox() {
  const body = /export async function openWithShot\([^{]*\{\n([\s\S]*?)\n\}\n/.exec(src('src/services/feedbackShot.ts'))?.[1];
  assert.ok(body, 'openWithShot 을 못 찾음');
  const js = body.replace(/let timer:[^;]+;/, 'let timer;').replace(/new Promise<null>/, 'new Promise');
  const box = new Function(`let shot = null; let opening = false;
    return { open: async (go, capture, wait) => {\n${js}\n}, peek: () => shot };`)() as {
    open: (go: () => void, capture: () => Promise<string | null>, wait: number) => Promise<void>; peek: () => string | null;
  };
  return box;
}

test('찍고 나서 연다. 못 찍어도, 오래 걸려도 꼭 연다', async () => {
  const b = shotBox();
  let n = 0;
  await b.open(() => { n += 1; }, async () => 'data:image/jpeg;base64,AAA', 50);
  assert.equal(b.peek(), 'data:image/jpeg;base64,AAA');
  await b.open(() => { n += 1; }, async () => { throw new Error('x'); }, 50);
  assert.equal(b.peek(), null); // 앞에 찍은 것이 다음 의견에 붙지 않는다
  await b.open(() => { n += 1; }, () => new Promise(() => {}), 20);
  assert.equal(b.peek(), null);
  assert.equal(n, 3);
});

test('두 번 눌러도 한 번만 연다', async () => {
  const b = shotBox();
  let n = 0;
  await Promise.all([0, 1, 2].map(() => b.open(() => { n += 1; }, () => new Promise((r) => { setTimeout(() => r(null), 10); }), 50)));
  assert.equal(n, 1);
});

test('부품이 없는 빌드에서는 부르지 않고, 웹 파일은 부품을 가져오지 않는다', () => {
  const nat = src('src/services/screenShot.native.ts');
  assert.ok(nat.indexOf('if (!hasShot()) return null;') < nat.indexOf("require('react-native-view-shot')"));
  assert.doesNotMatch(nat, /^import .*react-native-view-shot/m);
  assert.doesNotMatch(src('src/services/screenShot.ts'), /view-shot/);
});

test('의견으로 가는 버튼은 화면을 찍고 연다(초대 코드 창 안의 버튼은 창이 닫히는 중이라 빼 둔다)', () => {
  for (const p of ['app/tabs/home.tsx', 'app/profile/settings.tsx', 'app/tabs/coach.tsx', 'src/components/InviteCode.tsx']) assert.match(src(p), /openWithShot\(\(\) => router\.push\([`']\/profile\/feedback/, p);
  assert.match(src('app/profile/feedback.tsx'), /방금 보던 화면이 저절로 붙었어요/);
});
