/**
 * 12/25 대표 — 작은 헬스장: 케이블 · 머신이 몇 가지만 있는 경우(낱개 기구)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLocalPlan } from '../planner';
import {
  GYM_KIT, GYM_PIECES, HOME_KIT, NO_RACK, canDo, fullProfile, isPartial, keepPieces, kitOf, kitSummary, noteSaving, piecesHeld, sameKit, serverEquip, serverProfile, withPieces,
} from '../../data/equipment';
import { EX } from '../../data/exercises';
import type { UserProfile } from '../../types';

const prof = (equip: string[] | undefined, over: Partial<UserProfile> = {}): UserProfile =>
  ({ sex: 'male', age: '30', height: '175', weight: '70', goal: 'muscle', env: 'gym', days: 4, level: 2, food: 'self', allergy: '', ...(equip ? { equip } : {}), ...over } as unknown as UserProfile);
const read = (rel: string): string => readFileSync(rel, 'utf8');

test('낱개를 안 고르면 예전과 똑같다 — 케이블 · 머신이 켜져 있으면 그 종류 종목이 전부 된다', () => {
  const kit = kitOf(prof([...GYM_KIT]));
  // 밴드만 쓰는 종목은 헬스장에 밴드가 늘 있다고 보지 않아 원래 빠진다(12/2)
  for (const e of EX.filter((x) => x.pl.includes('gym') && x.eq.some((q) => q !== 'band'))) assert.ok(canDo(e.id, kit), e.id);
  assert.equal(kitSummary(prof([...GYM_KIT])), '일반 헬스장');
  assert.equal(kitSummary(prof(['bb', 'db', 'mc'])), '케이블 · 스미스 없음');
});

test('랫풀다운만 있는 헬스장 — 랫풀다운은 되고 케이블로우 · 푸시다운 · 크로스오버는 안 된다', () => {
  const kit = kitOf(prof(['bb', 'db', 'cb.lat']));
  for (const id of ['latpull', 'widelatpull', 'closelatpull', 'straightarmpull']) assert.ok(canDo(id, kit), id);
  for (const id of ['cablerow', 'pushdown', 'ropepushdown', 'crossover', 'cablecurl', 'facepull', 'cablecrunch', 'legpress']) assert.ok(!canDo(id, kit), id);
});

test('높이 조절 케이블만 있으면 푸시다운 · 컬 · 페이스풀은 되고 랫풀다운 · 케이블로우는 안 된다', () => {
  const kit = kitOf(prof(['db', 'cb.free']));
  for (const id of ['pushdown', 'cablecurl', 'facepull', 'crossover', 'cablelatraise']) assert.ok(canDo(id, kit), id);
  for (const id of ['latpull', 'cablerow']) assert.ok(!canDo(id, kit), id);
});

test('머신이 몇 가지만 — 고른 머신만 되고, 목록에 없는 머신(핵스쿼트 · 이너 타이)은 안 된다', () => {
  const kit = kitOf(prof(['bb', 'db', 'mc.legpress', 'mc.chest']));
  for (const id of ['legpress', 'chestpressmc']) assert.ok(canDo(id, kit), id);
  for (const id of ['legext', 'legcurl', 'pecdeck', 'seatedrowmc', 'hacksquat', 'hipadduction', 'seatedcalf', 'latpull']) assert.ok(!canDo(id, kit), id);
  // 덤벨로도 되는 종목은 그대로 된다
  assert.ok(canDo('reardeltfly', kit));
});

test('펙덱 하나만 없는 헬스장 — 펙덱만 빠지고 다른 머신 종목(핵스쿼트 · 카프 · 로우 머신)은 그대로', () => {
  const eq = withPieces([...GYM_KIT], 'mc', piecesHeld('mc', GYM_KIT).filter((k) => k !== 'mc.fly'));
  const kit = kitOf(prof(eq));
  assert.ok(!canDo('pecdeck', kit));
  for (const id of ['hacksquat', 'seatedcalf', 'hipadduction', 'seatedrowmc', 'machinepreacher', 'legpress', 'legcurl', 'latpull']) assert.ok(canDo(id, kit), id);
  // '그 밖의 머신'을 끄면 목록에 없는 머신 종목이 빠진다
  const few = kitOf(prof(eq.filter((k) => k !== 'mc.etc')));
  for (const id of ['hacksquat', 'seatedcalf', 'seatedrowmc']) assert.ok(!canDo(id, few), id);
  assert.ok(canDo('legpress', few));
});

test('레그컬 칩은 레그컬 세 가지(레그컬 · 라잉 · 시티드)를 같이 연다', () => {
  const on = kitOf(prof(['db', 'mc.legcurl']));
  const off = kitOf(prof(['db', 'mc.legpress']));
  for (const id of ['legcurl', 'lyinglegcurl', 'seatedlegcurl']) {
    assert.ok(canDo(id, on), id);
    assert.ok(!canDo(id, off), id);
  }
});

test('케이블에서 랫풀다운을 껐으면 머신이 다 있어도 랫풀다운을 넣지 않는다', () => {
  // 랫풀다운은 '케이블 · 머신' 종목이라 예전 규칙으로는 머신만 있어도 됐다(12/25 검수: 꺼도 루틴에 들어갔다)
  const kit = kitOf(prof(['bb', 'db', 'sm', 'mc', 'cb.row', 'cb.free']));
  for (const id of ['latpull', 'widelatpull', 'closelatpull', 'revlatpull', 'onearmlatpull']) assert.ok(!canDo(id, kit), id);
  for (const id of ['cablerow', 'pushdown', 'legpress', 'hacksquat']) assert.ok(canDo(id, kit), id);
  // 케이블을 통째로 끈 사람(낱개를 안 연 사람)은 예전 그대로 — 머신이 있으면 랫풀다운이 된다
  assert.ok(canDo('latpull', kitOf(prof(['bb', 'db', 'mc']))));
  assert.ok(!canDo('cablerow', kitOf(prof(['bb', 'db', 'mc']))));
});

test('낱개 목록에 앱에서 뺀 종목의 기구는 없다 — 칩마다 그 칩으로 열리는 종목이 있다', () => {
  for (const kind of ['cb', 'mc'] as const) {
    for (const piece of GYM_PIECES[kind]) {
      const only = kitOf(prof([piece]));
      assert.ok(EX.some((e) => e.pl.includes('gym') && canDo(e.id, only)), piece);
    }
  }
  assert.equal(GYM_PIECES.cb.length + GYM_PIECES.mc.length, 9);
});

test('일부만 있는 헬스장의 자동 루틴에는 없는 기구 종목이 하나도 없다 — 주 2~6일 · 경력 1~3', () => {
  const kits: string[][] = [
    ['bb', 'db', 'cb.lat'], ['db', 'cb.lat', 'cb.row', 'mc.legpress'], ['db', 'sm', 'mc.legext', 'mc.legcurl', 'mc.chest'],
    ['bb', 'db', 'cb', 'mc.fly'], ['db', 'cb.free'], ['mc.legpress', 'mc.chest', 'mc.etc', 'cb.lat'], ['bb', 'db', 'sm', 'mc', 'cb.row', 'cb.free'], ['db', 'cb', 'mc.etc'],
  ];
  for (const equip of kits) for (const days of [2, 3, 4, 5, 6] as const) for (const level of [1, 2, 3] as const) {
    const p = prof(equip, { days, level } as Partial<UserProfile>);
    const kit = kitOf(p);
    const plan = buildLocalPlan(p);
    assert.ok(plan.days.length > 0, `${equip} ${days}일: 빈 루틴`);
    for (const d of plan.days) {
      assert.ok(d.ids.length >= 3, `${equip} 주 ${days}일 경력 ${level} ${d.name}: ${d.ids.length}종목`);
      for (const id of d.ids) assert.ok(canDo(id, kit), `${equip} ${days}일 ${level}: ${id}`);
    }
  }
});

test('가진 머신은 루틴에 쓰인다 — 레그프레스만 고른 사람의 하체 날에 레그프레스가 나온다', () => {
  const plan = buildLocalPlan(prof(['bb', 'db', 'mc.legpress', 'cb.lat'], { days: 4, level: 1 } as Partial<UserProfile>));
  const ids = plan.days.flatMap((d) => d.ids);
  assert.ok(ids.includes('legpress'), ids.join(','));
  assert.ok(ids.some((id) => ['latpull', 'closelatpull', 'widelatpull'].includes(id)), ids.join(','));
});

test('낱개 켜고 끄기 — 다 켜면 종류 하나로, 다 끄면 그 종류가 없어진다', () => {
  let eq = withPieces([...GYM_KIT], 'mc', piecesHeld('mc', GYM_KIT).filter((k) => k !== 'mc.fly'));
  assert.ok(!eq.includes('mc') && eq.includes('mc.legpress') && !eq.includes('mc.fly'));
  assert.ok(isPartial('mc', eq) && !isPartial('cb', eq));
  assert.equal(kitSummary(prof(eq)), '머신 일부');
  eq = withPieces(eq, 'mc', [...GYM_PIECES.mc]);
  assert.deepEqual([...eq].sort(), [...GYM_KIT].sort());
  eq = withPieces(eq, 'cb', []);
  assert.equal(kitSummary(prof(eq)), '케이블 없음');
  assert.equal(kitSummary(prof(['bb', 'db', 'cb.lat', 'mc.legpress'])), '스미스 없음, 케이블 · 머신 일부');
});

test('서버에는 낱개 이름까지 올린다(1/2) — 저장 규칙(firestore.rules)의 목록 밖 이름이 없다. 규칙이 예전 것이면 예전 이름만 다시 올린다', () => {
  const rules = read('firestore.rules');
  const m = rules.match(/p\.equip\.hasOnly\(\[([^\]]+)\]\)/);
  assert.ok(m);
  const allowed = new Set(m![1].split(',').map((x) => x.trim().replace(/'/g, '')));
  const all = ['bb', 'db', 'sm', NO_RACK, ...GYM_PIECES.cb, ...GYM_PIECES.mc];
  assert.deepEqual(fullProfile(prof(all)).equip, all);
  for (const k of [...all, ...GYM_KIT, ...HOME_KIT]) assert.ok(allowed.has(k), k);
  assert.ok(all.length + 4 <= Number(rules.match(/p\.equip\.size\(\) <= (\d+)/)![1]));
  const p = serverProfile(prof(['bb', 'db', NO_RACK, 'cb.lat', 'cb.row', 'mc.legpress']));
  assert.deepEqual(p.equip, ['bb', 'db']);
  for (const k of p.equip!) assert.ok(allowed.has(k), k);
  for (const k of serverEquip([...GYM_KIT, ...GYM_PIECES.cb, ...GYM_PIECES.mc])) assert.ok(allowed.has(k), k);
  // 낱개가 없으면 같은 객체 그대로(쓸데없이 새로 만들지 않는다)
  const plain = prof(['bb', 'db', 'mc']);
  assert.equal(serverProfile(plain), plain);
  assert.equal(fullProfile(plain), plain);
  // 저장 함수 둘 다 한 곳(putProfileDoc)으로 올린다
  const src = read('src/services/authService.ts');
  assert.equal((src.match(/await putProfileDoc\(profile, /g) ?? []).length, 2);
  assert.match(src, /write\(fullProfile\(profile\)\)[\s\S]{0,320}'permission-denied'[\s\S]{0,120}write\(serverProfile\(mess \? \{ \.\.\.profile, food: 'family' \} : profile\)\)/);
  assert.ok(!/\{ profile \}|\{ profile, onboardingDone/.test(src));
});

test('서버 값이 돌아와도 이 기기의 낱개 선택이 남는다 — 다른 기기에서 바꿨으면 서버 값을 따른다', () => {
  const local = prof(['bb', 'db', 'cb.lat', 'mc.legpress']);
  const same = keepPieces(prof(['db', 'bb']), local);
  assert.deepEqual(same.equip, local.equip);
  // 다른 기기에서 스미스를 켰다 → 서버 값
  assert.deepEqual(keepPieces(prof(['bb', 'db', 'sm']), local).equip, ['bb', 'db', 'sm']);
  // 서버 값에 낱개가 들어 있으면 그것이 답이다(1/2) — 다른 기기에서 레그프레스를 껐다
  assert.deepEqual(keepPieces(prof(['bb', 'db', 'cb.lat']), local).equip, ['bb', 'db', 'cb.lat']);
  // 홈트로 바꿨다 → 서버 값
  assert.deepEqual(keepPieces(prof(['db'], { env: 'home' } as Partial<UserProfile>), local).equip, ['db']);
  // 이 기기에 낱개가 없으면 건드리지 않는다
  const srv = prof(['bb', 'db']);
  assert.equal(keepPieces(srv, prof(['bb', 'db'])), srv);
  assert.match(read('src/services/session.ts'), /keepPieces\(u\.profile, app\.profile\)/);
  // 저장은 서버에 먼저 쓰고 기기 값을 나중에 바꾼다 — 쓰자마자 돌아온 서버 값에, 기기에는 아직 없는 낱개를 얹어야 한다(오프라인 저장)
  const old = prof([...GYM_KIT]);
  assert.deepEqual(keepPieces(prof(['bb', 'db']), old).equip, ['bb', 'db']);
  noteSaving(local);
  assert.deepEqual(keepPieces(prof(['bb', 'db']), old).equip, local.equip);
  // 다른 설정이 내려오면 서버 값
  assert.deepEqual(keepPieces(prof(['bb', 'db', 'sm']), old).equip, ['bb', 'db', 'sm']);
  // 낱개 없는 값을 저장하면 잊는다
  noteSaving(prof(['bb', 'db']));
  assert.deepEqual(keepPieces(prof(['bb', 'db']), old).equip, ['bb', 'db']);
  const auth = read('src/services/authService.ts');
  assert.equal(auth.split('noteSaving(profile);').length - 1, 1);
});

test('다른 기기 · 예전 앱은 일부만 있는 종류를 없음으로 읽는다(안전한 쪽)', () => {
  const kit = kitOf(prof(serverEquip(['bb', 'db', 'cb.lat', 'mc.legpress'])));
  for (const id of ['latpull', 'legpress', 'pushdown']) assert.ok(!canDo(id, kit), id);
});

test('낱개 하나만 달라도 기구가 바뀐 것으로 본다(내 정보 › 루틴 다시 짜기 물음)', () => {
  const a = prof(['bb', 'db', 'mc.legpress', 'mc.chest']);
  const b = prof(['bb', 'db', 'mc.legpress']);
  assert.equal(kitSummary(a), kitSummary(b));
  assert.ok(!sameKit(a, b));
  assert.ok(sameKit(a, prof(['db', 'bb', 'mc.chest', 'mc.legpress'])));
  assert.match(read('app/profile/edit.tsx'), /!sameKit\(profile, p\)/);
});

test('화면 — 칩 여섯 개(스쿼트랙은 바벨 옆), 낱개는 눌러야 펼쳐진다', () => {
  const src = read('src/components/onboard/EquipPicker.tsx');
  assert.match(src, /const \[detail, setDetail\] = useState\(partial\)/);
  assert.match(src, /\{detail \? openKinds\.map/);
  assert.match(src, /SMALL_KIT: Kit\[\] = \['bb', 'rack', 'db', 'mc', 'cb', 'sm'\]/);
  assert.match(src, /pool\.includes\(k\) \|\| \(env === 'gym' && \(isPiece\(k\) \|\| k === NO_RACK\)\)/);
});
