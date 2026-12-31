/**
 * 오늘의 팁 자동 연동(12/24) — 서버 규칙(functions/src/guideFeed.ts)과 앱 쪽 합치기(../guideFeed.ts)를 한자리에서 본다.
 * 인스타 응답은 실제로 받은 것이 아니라 메타 문서의 응답 모양에 맞춰 만든 예시다(토큰이 없다). 캡션 글은 우리가 게시한 문구.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  FEED_PATH, IgError, PAST, SINCE, coverPath, hashtagsOf, keysOf, partsOf, readMedia, redact, runSync, selectGuides, titleOf,
  type Feed, type IgMedia, type SyncIo,
} from '../../../functions/src/guideFeed';
import { GUIDE_FEED_URL, guideCoverUrl, mergeGuides, parseGuideFeed } from '../guideFeed';

const DIAMOND = '다이아몬드 푸시업, 매일 30일 하면 어떻게 될까요?\n힌트는 팔꿈치예요.\n\n#다이아몬드푸시업 #푸시업 #맨몸운동 #삼두운동 #홈트';
const BENCH = '벤치프레스, 바를 잡기 전에 절반이 결정됩니다.\n그립 → 고정 → 바 빼기 → 내리기 → 밀기. 다섯 단계만 순서대로.\n#밀리터리프렌즈 #벤치프레스 #가슴운동';
const POTATO = '삶은 감자 두 개, 근육까지 갈까요? 🥔\n가요. 다만 \'재료\'가 아니라 \'연료\'로요.\n#삶은감자 #식단 #밀리터리프렌즈';

/** 예시 — 문서의 IG Media 모양 */
const post = (code: string, day: string, caption: string | undefined, more: Partial<IgMedia> = {}): IgMedia => ({
  id: `1789${code}`, shortcode: code, permalink: `https://www.instagram.com/reel/${code}/`, media_type: 'VIDEO', media_product_type: 'REELS',
  timestamp: `${day}T09:05:00+0000`, thumbnail_url: `https://example.test/${code}.jpg`, ...(caption === undefined ? {} : { caption }), ...more,
});

// ─── 캡션 읽기 ────────────────────────────────────────────────────────────

test('팁 연동: 제목 · 한 줄은 캡션 첫 줄 · 둘째 줄 그대로', () => {
  assert.deepEqual(titleOf(DIAMOND), { title: '다이아몬드 푸시업, 매일 30일 하면 어떻게 될까요?', hook: '힌트는 팔꿈치예요.' });
  assert.deepEqual(titleOf(BENCH), {
    title: '벤치프레스, 바를 잡기 전에 절반이 결정됩니다.', hook: '그립 → 고정 → 바 빼기 → 내리기 → 밀기. 다섯 단계만 순서대로.',
  });
  assert.deepEqual(titleOf('\n  \n한 줄뿐인 캡션\n#가슴운동'), { title: '한 줄뿐인 캡션', hook: '' });
  assert.deepEqual(titleOf('#밀리터리프렌즈 #등운동'), { title: '', hook: '' });
});

test('팁 연동: 첫 줄이 두 문장이면 나눠 쓴다 — 소수점 · 번호 · vs. 에서는 자르지 않는다', () => {
  assert.deepEqual(titleOf('월요일 가슴날인데, 벤치프레스에 자리가 없다면? 기다리지 말고 비어 있는 펙덱부터 하세요.\n▪️ 월요일 가슴 순서'), {
    title: '월요일 가슴날인데, 벤치프레스에 자리가 없다면?', hook: '기다리지 말고 비어 있는 펙덱부터 하세요.',
  });
  assert.equal(titleOf('그립은 어깨너비 1.5배 안쪽이 먼저입니다').title, '그립은 어깨너비 1.5배 안쪽이 먼저입니다');
  assert.equal(titleOf('바벨 vs. 덤벨 어느 쪽이 셀까').title, '바벨 vs. 덤벨 어느 쪽이 셀까');
  // 두 번째 문장 자리에 이모지만 있으면 둘째 줄을 한 줄로
  assert.deepEqual(titleOf(POTATO), { title: '삶은 감자 두 개, 근육까지 갈까요?', hook: '가요. 다만 \'재료\'가 아니라 \'연료\'로요.' });
});

test('팁 연동: 목록 줄은 한 줄 설명으로 쓰지 않는다', () => {
  for (const line of ['1. 줄 끝을 잡고, 손등이 위로 오게 돌려 잡기', '1 무릎 당기기 30초', '▪️ 월요일 가슴 순서', '✔ 광배: 팔꿈치를 옆구리로', '- 티바 로우',
    '1주 차 — 3분. 무릎은 굽혀도 괜찮아요.', '1주: 허벅지 앞이 떨릴 수 있어요']) {
    assert.deepEqual(titleOf(`페이스풀, 얼굴로 당기지 마세요.\n\n${line}`), { title: '페이스풀, 얼굴로 당기지 마세요.', hook: '' }, line);
  }
  assert.equal(titleOf('푸시업 30일\n30일 하면 이렇게 됩니다').hook, '30일 하면 이렇게 됩니다');
  assert.equal(titleOf('푸시업 30일\n4주 하면 이렇게 됩니다').hook, '4주 하면 이렇게 됩니다');
});

test('팁 연동: 글에 섞인 해시태그 — 문장 안 하나는 # 만 떼고, 끝의 뭉치는 뺀다', () => {
  assert.equal(titleOf('오늘은 #벤치프레스 다섯 단계').title, '오늘은 벤치프레스 다섯 단계');
  assert.equal(titleOf('오늘은 #벤치프레스').title, '오늘은 벤치프레스');
  assert.equal(titleOf('벤치프레스 5단계 #가슴운동 #벤치프레스 #헬스').title, '벤치프레스 5단계');
});

test('팁 연동: 부위는 해시태그에서 — #가슴 도 #가슴운동 도, 없으면 상식', () => {
  const parts = (caption: string) => partsOf(hashtagsOf(caption));
  assert.deepEqual(parts('#등 #가슴'), ['가슴', '등']);
  assert.deepEqual(parts(BENCH), ['가슴']);
  assert.deepEqual(parts(DIAMOND), ['삼두', '맨몸']);
  assert.deepEqual(parts('#페이스풀 #어깨운동 #후면삼각근 #등운동 #케이블운동'), ['등', '어깨']);
  assert.deepEqual(parts('#팔운동'), ['이두', '삼두']);
  assert.deepEqual(parts('#팔운동 #삼두운동 #장두'), ['삼두']);
  // 전완 편은 '#팔운동'이 같이 붙어도 가슴 · 삼두 날에는 안 뜬다(12/25 '가는 전완?')
  assert.deepEqual(parts('#전완운동 #팔운동'), ['이두']);
  assert.deepEqual(parts('#허리스트레칭 #자기전스트레칭'), ['스트레칭']);
  assert.deepEqual(parts('#윗가슴'), ['가슴']);
  assert.deepEqual(parts('#앞허벅지'), ['하체']);
  assert.deepEqual(parts('#정강이운동'), ['하체']);
  // '#홈트'는 덤벨 편에도 붙는다 — 맨몸이 아니다
  assert.deepEqual(parts('#이두운동 #해머컬 #홈트'), ['이두']);
  // 위아래를 다 적은 편은 한 부위 이야기가 아니다
  assert.deepEqual(parts('#근육통 #하체운동 #가슴운동'), ['상식']);
  assert.deepEqual(parts('#전신운동 #가슴운동 #하체운동'), ['전신']);
  // 종목 이름은 부위로 치지 않는다(keysOf 로 맞춘다), 비슷한 낱말에 걸리지 않게
  assert.deepEqual(parts('#벤치프레스 #벤치100 #헬스'), ['상식']);
  assert.deepEqual(parts('#등산 #등록 #스코어'), ['상식']);
  assert.deepEqual(parts(''), ['상식']);
});

test('팁 연동: 해시태그 없이(또는 어느 편에나 붙는 말만 달고) 올리면 부위를 제목에서 찾는다', () => {
  const parts = (caption: string) => partsOf(hashtagsOf(caption), titleOf(caption).title);
  assert.deepEqual(parts('월요일 가슴날인데, 벤치프레스에 자리가 없다면?'), ['가슴']);
  assert.deepEqual(parts('등 운동, 이 순서로 하세요\n#헬스 #오운완'), ['등']);
  assert.deepEqual(parts('삼두 운동 4가지\n#맨몸운동'), ['삼두', '맨몸']);
  assert.deepEqual(parts('그립은 어깨너비로 잡으세요'), ['상식']);
  // 내용을 적은 해시태그가 있으면 그것만 본다
  assert.deepEqual(parts('가슴이 두근거릴 때 커피를 마시면?\n#카페인 #커피'), ['상식']);
});

test('팁 연동: 무엇에 관한 편인지는 앞의 해시태그 세 개에서 — 계정 이름 · 어느 편에나 붙는 말은 세지 않는다', () => {
  const keys = (caption: string) => keysOf(hashtagsOf(caption));
  assert.deepEqual(keys(BENCH), ['벤치프레스', '가슴운동']);
  assert.deepEqual(keys(DIAMOND), ['다이아몬드푸시업', '푸시업', '삼두운동']);
  assert.deepEqual(keys('#밀리터리프렌즈 #밀터프 #헬스 #운동 #오운완 #30일챌린지 #스쿼트'), ['스쿼트']);
  assert.deepEqual(keys('#밀리터리프레스 #어깨운동'), ['밀리터리프레스', '어깨운동']); // 계정 이름이 아니라 종목
  assert.deepEqual(keys('#헬스 #운동 #홈트'), []);
  assert.deepEqual(keys('#덤벨 #등 #레그익스텐션'), ['레그익스텐션']);
  // 뒤쪽에 묻어 가는 종목은 그 편의 주제가 아니다. 암벽 타는 클라이머는 '마운틴클라이머'가 아니다
  assert.deepEqual(keys('#클라이머 #체조 #보디빌더 #맨몸운동 #벤치프레스'), ['체조', '보디빌더']);
  assert.deepEqual(keys(''), []);
});

// ─── 고르기 ───────────────────────────────────────────────────────────────

test('팁 연동: 올린 릴스는 표시 없이 저절로 — 최신 먼저, 같은 코드는 한 번만, 카드뉴스는 아니다', () => {
  const { guides, left } = selectGuides([
    post('AAAAAAAAAA1', '2026-12-26', BENCH),
    post('AAAAAAAAAA3', '2026-12-28', DIAMOND),
    post('AAAAAAAAAA3', '2026-12-28', DIAMOND),
    post('AAAAAAAAAA2', '2026-12-27', POTATO),
    post('AAAAAAAAAA4', '2026-12-27', '카드뉴스', { media_type: 'CAROUSEL_ALBUM', media_product_type: 'FEED' }),
    post('AAAAAAAAAA6', '2026-12-27', undefined), // 캡션 없이 올린 편
    post('AAAAAAAAAA7', '2026-12-27', '#가슴운동'), // 쓸 글이 없다
  ]);
  assert.deepEqual(guides.map((g) => g.ig), ['AAAAAAAAAA3', 'AAAAAAAAAA2', 'AAAAAAAAAA1']);
  assert.deepEqual(guides[0], {
    ig: 'AAAAAAAAAA3', title: '다이아몬드 푸시업, 매일 30일 하면 어떻게 될까요?', hook: '힌트는 팔꿈치예요.', tags: ['삼두', '맨몸'],
    keys: ['다이아몬드푸시업', '푸시업', '삼두운동'], at: '2026-12-28T09:05:00.000Z', thumb: 'https://example.test/AAAAAAAAAA3.jpg',
  });
  assert.deepEqual(left, ['AAAAAAAAAA6 글 없음', 'AAAAAAAAAA7 글 없음']);
});

test('팁 연동: 연동 전에 올린 편은 PAST 에 적은 것만', () => {
  const { guides, left } = selectGuides([...PAST, 'DDDDDDDDDD1'].map((code) => post(code, SINCE.slice(0, 10), BENCH)));
  assert.deepEqual(guides.map((g) => g.ig), [...PAST]);
  assert.deepEqual(left, []); // 예전 편은 빠진 까닭도 남기지 않는다
  assert.equal(new Set(PAST).size, PAST.length);
  assert.ok(PAST.every((code) => /^[\w-]{11}$/.test(code))); // 한 글자라도 틀리면 그 편만 조용히 안 뜬다
});

test('팁 연동: 광고 · 가많실 · 남의 음원은 저절로 빠지고 까닭이 남는다', () => {
  const mine = { media_url: 'https://example.test/a.mp4' };
  const { guides, left } = selectGuides([
    post('BBBBBBBBBB1', '2026-12-26', BENCH, mine),
    post('BBBBBBBBBB2', '2026-12-26', `${BENCH} #광고`, mine),
    post('BBBBBBBBBB3', '2026-12-26', '[광고] 새 단백질 음료', mine),
    post('BBBBBBBBBB4', '2026-12-26', '헬스장에서 가장 많이 하는 실수들 입니다💪\n#가슴운동', mine),
    post('BBBBBBBBBB5', '2026-12-26', BENCH), // 인스타 음악을 깐 편 — 영상 주소가 안 온다
    post(PAST[0], '2026-12-20', BENCH), // 소리를 이미 확인한 편은 그대로 싣는다
  ]);
  assert.deepEqual(guides.map((g) => g.ig), ['BBBBBBBBBB1', PAST[0]]);
  assert.deepEqual(left, ['BBBBBBBBBB2 광고', 'BBBBBBBBBB3 광고', 'BBBBBBBBBB4 가많실', 'BBBBBBBBBB5 남의 음원']);
  // 영상 주소가 하나도 안 오면 권한 탓이다 — 음원으로 가르지 않는다
  assert.equal(selectGuides([post('BBBBBBBBBB1', '2026-12-26', BENCH), post('BBBBBBBBBB5', '2026-12-26', BENCH)]).guides.length, 2);
});

test('팁 연동: 광고 · 시리즈 · 앱 홍보를 가르는 글', () => {
  const why = (caption: string) => selectGuides([post('BBBBBBBBBB1', '2026-12-26', caption)]).left[0]?.slice(12) ?? '';
  for (const c of ['광고 | OO 프로틴', '( 광고 ) 새 스트랩', '새 스트랩 써 봤어요\n#제품제공', '새 스트랩\n업체에서 제품을 무상으로 제공받았어요', '유료 광고 포함\n새 음료',
    '새 음료\n#단백질 #ad', '스트랩 추천\n쿠팡 파트너스 활동으로 수수료를 받아요', '새 스트랩\n#협찬']) assert.equal(why(c), '광고', c);
  for (const c of ['내돈내산 후기예요\n#광고아님', '협찬 아니고 직접 샀어요', '광고 없이 말할게요', '시중 제품이 제공하는 단백질은 몇 g일까요?', '아침 공복 운동\n#address',
    '페이스풀에서 가장 많이 하는 실수, 팔꿈치 높이예요.', '앱도미널 크런치 자세']) assert.equal(why(c), '', c);
  assert.equal(why('헬스장에서 가장 많이 하는 실수들 입니다💪'), '가많실');
  // 앱을 이미 쓰는 사람에게 앱 광고를 띄우지 않는다. 본문 끝의 출시 안내는 어느 편에나 있다
  assert.equal(why('멸치 키우기 🐟→💪\n놀림받던 멸치가 앱에서 지금 내 몸을 3D로 봤어요.'), '앱 홍보');
  assert.equal(why('밀리터리트래커, 1월 1일 나옵니다'), '앱 홍보');
  assert.equal(why(`${BENCH}\n\n밀리터리트래커 · 1월 1일 출시 · 신청은 프로필 링크`), '');
});

test('팁 연동: shortcode · media_product_type 이 안 와도 싣는다', () => {
  const { guides: [bare] } = selectGuides([post('BBBBBBBBBB1', '2026-12-26', BENCH, { shortcode: undefined, media_product_type: undefined })]);
  assert.equal(bare.ig, 'BBBBBBBBBB1');
});

// ─── 인스타 읽기 ──────────────────────────────────────────────────────────

const TOKEN = 'EAAexampleTokenForTests0123456789';
const ACCOUNTS = { data: [{ id: '111', username: 'someone_else' }, { id: '222', username: 'militaryfriends_official' }] };

/** 예시 응답을 차례로 돌려주는 가짜 fetch */
function fakeFetch(answers: { status?: number; body: unknown }[]) {
  const calls: { url: URL; auth: string | undefined }[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push({ url: new URL(url), auth: (init?.headers as Record<string, string> | undefined)?.Authorization });
    const a = answers[calls.length - 1] ?? { status: 500, body: null };
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

test('팁 연동: 우리 계정을 찾아 커서로 끝까지 읽는다 — 빈 장이 끼어도, 토큰은 헤더로만', async () => {
  const { fn, calls } = fakeFetch([
    { body: ACCOUNTS },
    { body: { data: [post('DDDDDDDDDD1', '2026-12-24', DIAMOND)], paging: { cursors: { after: 'c1' }, next: `https://graph.facebook.com/x?access_token=${TOKEN}` } } },
    { body: { data: [], paging: { cursors: { after: 'c2' }, next: 'https://graph.facebook.com/x' } } },
    { body: { data: [post('DDDDDDDDDD2', '2026-12-01', BENCH)], paging: { cursors: { after: 'c3' } } } },
  ]);
  const media = await readMedia(TOKEN, fn);
  assert.deepEqual(media.map((m) => m.shortcode), ['DDDDDDDDDD1', 'DDDDDDDDDD2']);
  assert.deepEqual(calls.map((c) => c.url.pathname), ['/v27.0/me/assigned_instagram_accounts', '/v27.0/222/media', '/v27.0/222/media', '/v27.0/222/media']);
  assert.deepEqual(calls.slice(1).map((c) => c.url.searchParams.get('after')), [null, 'c1', 'c2']);
  assert.ok(calls.every((c) => c.auth === `Bearer ${TOKEN}` && !c.url.href.includes(TOKEN)));
});

test('팁 연동: 중간에 한 장이라도 못 읽으면 던진다 — 오류 글에 토큰이 남지 않고, 190 은 죽은 토큰', async () => {
  const half = fakeFetch([
    { body: ACCOUNTS },
    { body: { data: [post('DDDDDDDDDD1', '2026-12-24', DIAMOND)], paging: { cursors: { after: 'c1' }, next: 'https://graph.facebook.com/x' } } },
    { status: 500, body: { error: { message: 'try later', code: 2 } } },
  ]);
  await assert.rejects(readMedia(TOKEN, half.fn), (e: unknown) => e instanceof IgError && !e.tokenDead);

  const dead = fakeFetch([{ status: 400, body: { error: { message: `Error validating access token ${TOKEN}: Session has expired`, code: 190 } } }]);
  await assert.rejects(readMedia(TOKEN, dead.fn), (e: unknown) => e instanceof IgError && e.tokenDead && !e.message.includes(TOKEN) && e.message.includes('expired'));

  // 200 'API access blocked.' 은 앱이 막힌 것 — 토큰 탓이 아니다. 같은 200 이라도 권한 부족은 여기 들지 않는다
  const answer = (message: string) => fakeFetch([{ status: 400, body: { error: { message, code: 200 } } }]).fn;
  await assert.rejects(readMedia(TOKEN, answer('API access blocked.')), (e: unknown) => e instanceof IgError && e.appBlocked && !e.tokenDead);
  await assert.rejects(readMedia(TOKEN, answer('Permissions error')), (e: unknown) => e instanceof IgError && !e.appBlocked);

  await assert.rejects(readMedia(TOKEN, fakeFetch([{ body: { data: [ACCOUNTS.data[0]] } }]).fn), /militaryfriends_official/);
  assert.equal(redact('다른 EAAotherToken123456 도', TOKEN), '다른 *** 도');
});

// ─── 한 번 돌기 ───────────────────────────────────────────────────────────

/** 저장소 흉내 — 쓴 목록은 실제처럼 JSON 을 거쳐 돌아온다 */
function world(media: IgMedia[]) {
  const w = {
    media, feed: null as string | null, covers: new Set<string>(), writes: 0, badCover: '', clock: Date.UTC(2026, 11, 24, 10),
    io: null as unknown as SyncIo,
  };
  w.io = {
    media: async () => w.media,
    readFeed: async () => (w.feed ? (JSON.parse(w.feed) as Feed) : null),
    writeFeed: async (f) => { w.feed = JSON.stringify(f); w.writes++; },
    saveCover: async (code) => { if (code === w.badCover) throw new Error('403'); w.covers.add(code); },
    dropCover: async (code) => { w.covers.delete(code); },
    now: () => new Date((w.clock += 60_000)),
  };
  return w;
}
const shown = (w: ReturnType<typeof world>) => parseGuideFeed(JSON.parse(w.feed!))!.items.map((i) => i.ig);

test('팁 연동: 새 편이 실리고, 바뀐 것이 없으면 다시 쓰지 않고, 지우면 빠진다', async () => {
  const w = world([post('EEEEEEEEEE1', '2026-12-26', BENCH), post('EEEEEEEEEE9', '2026-12-25', undefined)]);
  assert.deepEqual(await runSync(w.io), { changed: true, posts: 2, guides: 1, waiting: [], left: ['EEEEEEEEEE9 글 없음'], removed: [] });
  assert.deepEqual(shown(w), ['EEEEEEEEEE1']);

  assert.equal((await runSync(w.io)).changed, false);
  assert.equal(w.writes, 1);

  w.media = [post('EEEEEEEEEE2', '2026-12-28', DIAMOND), ...w.media];
  await runSync(w.io);
  assert.deepEqual(shown(w), ['EEEEEEEEEE2', 'EEEEEEEEEE1']);

  w.media = w.media.slice(0, 1);
  assert.deepEqual((await runSync(w.io)).removed, ['EEEEEEEEEE1']);
  assert.deepEqual(shown(w), ['EEEEEEEEEE2']);
  assert.deepEqual([...w.covers], ['EEEEEEEEEE2']);
});

test('팁 연동: 캡션을 고치면 글이 바뀌고 표지는 다시 옮기지 않는다', async () => {
  const w = world([post('FFFFFFFFFF1', '2026-12-26', BENCH)]);
  await runSync(w.io);
  const before = parseGuideFeed(JSON.parse(w.feed!))!.items[0];
  w.media = [post('FFFFFFFFFF1', '2026-12-26', BENCH.replace('절반이', '반이'))];
  await runSync(w.io);
  const after = parseGuideFeed(JSON.parse(w.feed!))!.items[0];
  assert.equal(after.title, '벤치프레스, 바를 잡기 전에 반이 결정됩니다.');
  assert.equal(after.cover, before.cover);
});

test('팁 연동: 표지를 못 받은 편은 다음 번으로 미룬다', async () => {
  const w = world([post('GGGGGGGGGG1', '2026-12-26', DIAMOND), post('GGGGGGGGGG2', '2026-12-25', BENCH)]);
  w.badCover = 'GGGGGGGGGG1';
  assert.deepEqual((await runSync(w.io)).waiting, ['GGGGGGGGGG1']);
  assert.deepEqual(shown(w), ['GGGGGGGGGG2']);
  w.badCover = '';
  await runSync(w.io);
  assert.deepEqual(shown(w), ['GGGGGGGGGG1', 'GGGGGGGGGG2']);
});

test('팁 연동: 게시물 · 캡션이 하나도 안 오면 멈춘다 — 앱 목록을 비우지 않는다', async () => {
  const w = world([post('HHHHHHHHHH1', '2026-12-26', BENCH)]);
  await runSync(w.io);
  const kept = w.feed;
  w.media = [];
  await assert.rejects(runSync(w.io));
  w.media = [post('HHHHHHHHHH1', '2026-12-26', undefined)];
  await assert.rejects(runSync(w.io));
  assert.equal(w.feed, kept);
  assert.ok(w.covers.has('HHHHHHHHHH1'));
});

// ─── 앱 ───────────────────────────────────────────────────────────────────

const BUNDLED = [
  { ig: 'KKKKKKKKKK1', at: '2027-01-28', title: '벤치프레스 5단계' },
  { ig: 'KKKKKKKKKK2', at: '2027-01-10', title: '풀데이 루틴' },
];
const feedOf = async (media: IgMedia[], skip?: string[]) => { const w = world(media); await runSync(w.io, skip); return parseGuideFeed(JSON.parse(w.feed!)); };
const merged = (feed: ReturnType<typeof parseGuideFeed>) => mergeGuides(BUNDLED, feed, ({ ig, at, title }) => ({ ig, at, title }));

test('팁 연동(앱): 최신 먼저 합치고, 묶인 편과 겹치면 묶인 편을 쓴다', async () => {
  const feed = await feedOf([
    post('LLLLLLLLLL1', '2027-02-24', DIAMOND), post('KKKKKKKKKK1', '2027-01-28', BENCH),
    post('LLLLLLLLLL2', '2027-01-20', BENCH), post('KKKKKKKKKK2', '2027-01-10', POTATO),
  ]);
  assert.deepEqual(merged(feed).map((g) => g.ig), ['LLLLLLLLLL1', 'KKKKKKKKKK1', 'LLLLLLLLLL2', 'KKKKKKKKKK2']);
  assert.equal(merged(feed)[1].title, '벤치프레스 5단계');
  assert.deepEqual(merged(null), BUNDLED);
});

test('팁 연동(앱): 인스타에서 지운 묶인 편은 빠진다 — 서버가 안 훑은 기간의 편은 건드리지 않는다', async () => {
  // 1/28 편이 지워졌고, 서버가 본 가장 오래된 게시물은 1/20 이다 → 1/10 편은 모르는 것이라 남긴다
  const feed = await feedOf([post('LLLLLLLLLL1', '2027-02-24', DIAMOND), post('LLLLLLLLLL2', '2027-01-20', BENCH)]);
  assert.deepEqual(merged(feed).map((g) => g.ig), ['LLLLLLLLLL1', 'LLLLLLLLLL2', 'KKKKKKKKKK2']);
});

test('팁 연동(앱): 아주 옛 게시물을 위에 고정해 두어도 묶인 편이 빠지지 않는다', async () => {
  const feed = await feedOf([post('LLLLLLLLLL0', '2025-03-01', POTATO), post('LLLLLLLLLL1', '2027-02-24', DIAMOND), post('LLLLLLLLLL2', '2027-02-20', BENCH)]);
  assert.deepEqual(merged(feed).map((g) => g.ig), ['LLLLLLLLLL1', 'LLLLLLLLLL2', 'KKKKKKKKKK1', 'KKKKKKKKKK2']);
});

test('팁 연동: 빼기로 한 편(skip)은 새 편도 앱에 묶인 편도 빠진다', async () => {
  const media = [post('LLLLLLLLLL1', '2027-02-24', DIAMOND), post('KKKKKKKKKK1', '2027-01-28', BENCH), post('KKKKKKKKKK2', '2027-01-10', POTATO)];
  assert.deepEqual(merged(await feedOf(media, ['LLLLLLLLLL1', 'KKKKKKKKKK1'])).map((g) => g.ig), ['KKKKKKKKKK2']);
  assert.deepEqual(selectGuides(media, ['LLLLLLLLLL1']).left, ['LLLLLLLLLL1 skip']);
});

test('팁 연동: 넣기로 한 편(add)은 연동 전에 올렸거나 저절로 빠지는 편이라도 싣는다 — skip 이 이긴다', () => {
  const media = [post('NNNNNNNNNN1', '2026-12-26', `${BENCH} #협찬`), post('NNNNNNNNNN2', '2026-11-02', DIAMOND), post('NNNNNNNNNN3', '2026-12-26', '#가슴운동')];
  const codes = media.map((m) => m.shortcode!);
  assert.deepEqual(selectGuides(media).guides, []);
  const { guides, left } = selectGuides(media, [], codes);
  assert.deepEqual(guides.map((g) => g.ig), ['NNNNNNNNNN1', 'NNNNNNNNNN2']);
  assert.deepEqual(left, ['NNNNNNNNNN3 글 없음']); // 제목으로 쓸 글이 없으면 실을 수 없다
  assert.deepEqual(selectGuides(media, codes, codes).guides, []);
});

test('팁 연동(앱): 깨진 목록은 버리고, 이상한 편은 그 편만 뺀다', () => {
  for (const bad of [null, 'x', {}, { v: 2, updatedAt: 'a', items: [] }, { v: 1, updatedAt: 'a' }]) assert.equal(parseGuideFeed(bad), null);
  const ok = { ig: 'MMMMMMMMMM1', title: '제목', hook: '', tags: ['가슴'], keys: ['벤치프레스'], at: '2026-12-24T09:05:00.000Z', cover: '1' };
  const f = parseGuideFeed({
    v: 1, updatedAt: 'a',
    items: [null, { ...ok, ig: '../../etc' }, { ...ok, at: '어제' }, { ...ok, cover: 'x&y' }, { ...ok, title: '' }, ok, { ...ok, title: '겹친 편' }],
  })!;
  assert.deepEqual(f.items, [ok]);
  const loose = parseGuideFeed({ v: 1, updatedAt: 'a', items: [{ ...ok, tags: undefined, keys: ['벤치프레스', 3] }] })!;
  assert.deepEqual(loose.items, [{ ...ok, tags: [] }]);
  // posts 가 없으면 지워졌다고 판단하지 않는다
  assert.equal(merged(f).length, BUNDLED.length + 1);
});

test('팁 연동: 서버가 쓰는 자리와 앱이 읽는 자리가 같다', () => {
  assert.ok(GUIDE_FEED_URL.includes(`/o/${encodeURIComponent(FEED_PATH)}?`));
  assert.ok(guideCoverUrl({ ig: 'NNNNNNNNNN1', cover: '7' }).endsWith(`/o/${encodeURIComponent(coverPath('NNNNNNNNNN1'))}?alt=media&v=7`));
});

test('팁 연동(앱): 웹 화면을 미리 그릴 때 저장소를 건드리지 않는다(건드리면 웹 묶음이 통째로 멈춘다)', () => {
  const src = readFileSync('src/stores/guideFeedStore.ts', 'utf8');
  assert.match(src, /onRehydrateStorage: \(\) => \(\) => \{ if \(typeof window !== 'undefined'\)/);
});
