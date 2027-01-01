/** 약관 · 방침을 바꿀 때(12/25) — 두 글의 시행일, 앱이 알리는 날짜, 바뀌는 내용이 서로 맞는지 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { LEGAL_NEXT_FROM, PRIVACY_NEXT_FROM } from '../../config/entitlements';

const kst = (at: number) => new Date(at + 9 * 3600_000).toISOString().slice(0, 10); // 한국 날짜
const pages = { terms: ['1.2', kst(LEGAL_NEXT_FROM), '12월 31일'], privacy: ['1.7', kst(PRIVACY_NEXT_FROM), '1월 8일'] } as const;
/** 1.6 에서 바뀐 점 표는 1.6 판에 남아 있다 */
const V16 = () => readFileSync('public/privacy-1-6.html', 'utf8');

test('두 글의 시행일이 앱이 알리는 날짜와 같고, 공고는 7일 전이다', () => {
  for (const [name, [v, DAY, until]] of Object.entries(pages)) {
    const src = readFileSync(`public/${name}.html`, 'utf8');
    const meta = src.match(/<div class="meta">([^<]+)<\/div>/)?.[1] ?? '';
    assert.match(meta, new RegExp(`시행일 ${DAY}`), name);
    assert.match(meta, new RegExp(`버전 ${v.replace('.', '\\.')}`), name);
    const told = meta.match(/공고일? (\d{4}-\d{2}-\d{2})/)?.[1] ?? '';
    assert.ok(Date.parse(DAY) - Date.parse(told) >= 7 * 86_400_000, `${name} 공고 ${told}`);
    assert.doesNotMatch(src, /날짜 정하기/, name);
    // 무엇이 바뀌는지, 그 전까지 어느 판이 적용되는지
    assert.match(src, new RegExp(`버전 ${v.replace('.', '\\.')}에서 바뀌는 내용`), name);
    // 그 전까지 적용되는 앞 버전도 읽을 수 있다
    const prev = src.match(new RegExp(`${until}까지는 버전 (1\\.\\d)[이가] 적용됩니다\\. <a href="/([a-z]+-[\\d-]+)">버전 \\1 보기`));
    assert.ok(prev, name);
    const old = readFileSync(`public/${prev[2]}.html`, 'utf8');
    assert.match(old, new RegExp(`<div class="meta">[^<]*버전 ${prev[1].replace('.', '\\.')}`), name);
    assert.match(old, new RegExp(`<a href="/${name}">새 버전 보기</a>`), name);
  }
});

test('약관 · 방침 · 삭제 안내가 말하는 계정 삭제 길이 앱에 있는 이름과 같다', () => {
  const tab = readFileSync('app/tabs/_layout.tsx', 'utf8').match(/name="my" options=\{\{ title: '([^']+)'/)?.[1];
  assert.ok(tab);
  assert.match(readFileSync('app/tabs/my.tsx', 'utf8'), />설정<\/Text>/);
  assert.match(readFileSync('app/profile/settings.tsx', 'utf8'), />계정 삭제<\/Text>/);
  for (const name of ['terms', 'privacy']) {
    const src = readFileSync(`public/${name}.html`, 'utf8');
    assert.ok(src.includes(`<b>${tab} → 설정 → 계정 삭제</b>`), name);
    assert.doesNotMatch(src, /<b>MY/, name);
  }
  const steps = readFileSync('public/delete-account.html', 'utf8').match(/<ol>[\s\S]*?<\/ol>/)?.[0] ?? '';
  assert.match(steps, new RegExp(`<b>${tab}</b>[\\s\\S]*<b>설정</b>[\\s\\S]*<b>계정 삭제</b>`));
});

test('가입한 뒤에도 설정에서 두 글을 열 수 있고, 바뀌기 전까지 알린다', () => {
  const src = readFileSync('app/profile/settings.tsx', 'utf8');
  assert.match(src, /Linking\.openURL\(LEGAL\.terms\)/);
  assert.match(src, /Linking\.openURL\(LEGAL\.privacy\)/);
  assert.match(src, /Date\.now\(\) < PRIVACY_NEXT_FROM && <Text/);
});

test('휴대폰 번호로 사전 신청을 확인하는 화면이 있으면 방침에도 적혀 있다 — 원문은 저장하지 않고 해시로만', () => {
  assert.match(readFileSync('src/components/WaitlistPhone.tsx', 'utf8'), /휴대폰 번호로 확인하기/);
  const src = readFileSync('public/privacy.html', 'utf8');
  assert.match(src, /<td>사전 신청 확인\(선택\)<\/td><td>[^<]*휴대폰 번호[^<]*원문은 저장하지 않습니다[^<]*해시/);
  // '연락처를 수집하지 않는다' 만 적으면 번호를 받는 화면과 어긋난다 — 연락처 목록이라고 분명히
  assert.doesNotMatch(src, /위치정보, 연락처, 광고 식별자/);
  // 서버 — 원문을 문서에 넣지 않는다
  const fn = readFileSync('functions/src/waitlist.ts', 'utf8');
  assert.match(fn, /createHash\('sha256'\)/);
});

test('오류 · 비정상 종료 기록 — 무엇을 · 어디로 · 얼마나 · 무엇이 바뀌는지 네 자리에 모두, 삭제 안내에도 적혀 있다', () => {
  const src = readFileSync('public/privacy.html', 'utf8');
  const part = (n: number) => src.split(`<h2>${n}. `)[1].split('<h2>')[0];
  const row = (html: string, head: string) => html.split('\n').find((l) => l.includes(`<tr><td>${head}`)) ?? '';
  const what = row(part(1), '오류 · 비정상 종료 기록');
  for (const w of ['코드에서 난 자리', '앱 버전', '기기 모델', '운영체제', '언어 설정', '임의 번호', 'IP 주소', '국가']) assert.ok(what.includes(w), w);
  const where = row(part(3), 'Expo (650 Industries, Inc.)');
  for (const w of ['제1항의 오류 · 비정상 종료 기록', '미국', '최대 93일']) assert.ok(where.includes(w), w);
  assert.match(part(4), /오류 · 비정상 종료 기록은 회원 정보와 연결하지 않아[^<]*최대 93일/);
  assert.match(row(V16().split('<h2>9. ')[1], '오류 · 비정상 종료 기록'), /<td>모으지 않음<\/td>/);
  assert.match(part(9), /오류 · 비정상 종료 기록은 2027년 1월 24일부터/);
  // IP 로 국가를 알 수 있으니 '위치정보를 전혀 수집하지 않는다'고 적지 않는다
  assert.doesNotMatch(src, /회사는 위치정보,/);
  assert.match(readFileSync('public/delete-account.html', 'utf8'), /모으는 앱의 오류 · 비정상 종료 기록은[^<]*최대 93일/);
});

test('방침 1.6: 건강 앱 연동으로 워치 운동 기록을 읽는다고 적는다(1.1.4 빌드부터 읽는다) — 본문과 바뀐 점 표 둘 다', () => {
  const src = readFileSync('public/privacy.html', 'utf8');
  assert.match(src, /운동 기록\(종류 · 시작 · 끝 시각 · 거리 · 칼로리\)<\/strong>도 기기에서 읽어 화면에 보여 줄 뿐 회사 서버에 저장하지 않습니다/);
  assert.match(V16(), /<td>워치 운동 기록\(건강 앱 연동\)<\/td><td>읽지 않음<\/td>/);
});

test('방침 1.6: 카카오톡 채널 문의 — 무엇을 · 누구에게 맡기고 · 얼마나 · 무엇이 바뀌는지 네 자리에 모두 적는다', () => {
  const src = readFileSync('public/privacy.html', 'utf8');
  const part = (n: number) => src.split(`<h2>${n}. `)[1].split('<h2>')[0];
  assert.match(part(1), /<tr><td>카카오톡 문의\(선택\)<\/td><td>[^<]*대화 내용[^<]*<\/td><td>[^<]*2027년 1월 1일부터/);
  assert.match(part(3), /카카오톡 채널로 주신 문의는 국내 사업자인 \(주\)카카오에 맡겨/);
  assert.match(part(4), /카카오톡 채널 문의 기록은 답변을 마친 날부터 3년/);
  assert.match(V16(), /<tr><td>카카오톡 문의<\/td><td>없음<\/td>/);
  // 국내 업체라 국외 이전 표에는 넣지 않는다
  assert.doesNotMatch(part(3).split('</table>')[0], /카카오/);
});

test('방침 1.7: 다른 앱 기록 가져오기 · 의견에 붙는 화면 · 유산소 — 본문과 바뀐 점 표에 모두, 앱의 동의 글과 같은 말', () => {
  const src = readFileSync('public/privacy.html', 'utf8');
  const part = (n: number) => src.split(`<h2>${n}. `)[1].split('<h2>')[0];
  assert.match(part(1), /<tr><td>다른 앱 기록 가져오기\(선택\)<\/td><td>[^<]*기기 밖으로 나가지 않습니다[^<]*저장하지 않습니다/);
  assert.match(part(3), /Anthropic, PBC[\s\S]*다른 앱 기록 가져오기"에서 골라낸 화면 · 캡처 · 붙여 넣은 글/);
  assert.match(part(3), /<b>화면 전송 동의<\/b>를 따로 한 번 묻습니다/);
  for (const w of ['다른 앱 기록 가져오기', '의견에 붙는 화면', 'AI 코치에 보내는 운동 기록']) assert.ok(part(9).includes(`<tr><td>${w}</td>`), w);
  assert.match(readFileSync('src/services/importLogs.ts', 'utf8'), /외부 AI 서비스\(Anthropic, 미국\)/);
});
