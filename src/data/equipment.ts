/**
 * 가진 기구 (2026-11-25 클라이언트 요청 — 없는 기구 종목은 자동 루틴에 절대 넣지 않는다).
 *
 * 종목의 eq 는 '이 중 하나만 있으면 된다'(예: 런지 bw/db). 그 밖에 eq 에 없는 받침 기구 두 가지를 따로 본다:
 *  - bar   : 턱걸이바(매달리기) — 풀업 · 친업 · 행잉 레그레이즈 · 인버티드 로우 …
 *  - bench : 벤치(또는 의자 · 단단한 박스) — 덤벨 벤치 · 인클라인 · 벤치딥스 · 불가리안 · 스텝업 …
 *  - rack  : 스쿼트랙(2027-01-02 대표) — 바벨을 어깨 높이에서 받아야 하는 종목(바벨 스쿼트 · 오버헤드 프레스 …)
 * 헬스장은 bar · bench 가 늘 있다고 본다. 프로필에 equip 이 없으면(예전 사용자) 예전 가정 그대로.
 */
import { exById, type Equip, type Place } from './exercises';
import type { UserProfile } from '../types';
import { t } from '../i18n';

/** 가진 것으로 고를 수 있는 기구 — 맨몸(bw)은 늘 있다 */
export type Kit = Exclude<Equip, 'bw'> | 'bar' | 'bench' | 'rack';

/** 헬스장에서 '작은 헬스장이면 빼기' 로 고를 수 있는 것 */
export const GYM_KIT: Kit[] = ['bb', 'db', 'mc', 'cb', 'sm'];
/**
 * 스쿼트랙이 없다는 표시(2027-01-02 대표 "소규모 헬스장에 스쿼트랙도 추가"). 있다고 적지 않고 없다고 적는다 —
 * 그 전에 기구를 고른 사람의 목록에는 스쿼트랙 이야기가 없는데, 그것을 '없음'으로 읽으면 하던 바벨 스쿼트가 루틴에서 사라진다.
 */
export const NO_RACK = 'norack';
/** 스쿼트랙이 있나 — 바벨이 없으면 쓸 일이 없다 */
export const hasRack = (equip: readonly string[]): boolean => equip.includes('bb') && !equip.includes(NO_RACK);
/** 스쿼트랙을 켜고 끈 새 목록. 켜면 바벨도 같이 켠다 */
export function withRack(equip: readonly string[], on: boolean): string[] {
  const rest = equip.filter((k) => k !== NO_RACK);
  return on ? (rest.includes('bb') ? rest : ['bb', ...rest]) : [...rest, NO_RACK];
}
/**
 * 작은 헬스장의 낱개 기구(2026-12-25 대표 "케이블이 조금만 있거나 머신이 조금만 있는 경우가 반영이 안 됐다").
 * 'cb' · 'mc' 는 그 종류가 다 있다는 뜻이고, 몇 가지만 있으면 'cb' · 'mc' 를 빼고 낱개 이름만 적는다.
 *  예) 랫풀다운과 레그프레스만 있는 헬스장 = ['bb', 'db', 'cb.lat', 'mc.legpress']
 * 2027-01-02 부터 낱개 이름도 서버에 올린다 — 코치와 다른 기기가 '머신 없음'으로 읽어 레그프레스가 있는 사람에게 없다고 말했다.
 * 저장 규칙(firestore.rules validProfile)이 아직 예전 것이면 예전 9개 이름만 다시 올린다(authService · serverProfile).
 */
export type GymPiece =
  | 'cb.lat' | 'cb.row' | 'cb.free'
  | 'mc.legpress' | 'mc.legext' | 'mc.legcurl' | 'mc.chest' | 'mc.fly' | 'mc.etc';
export type PieceKind = 'cb' | 'mc';
export const PIECE_KINDS: PieceKind[] = ['cb', 'mc'];
export const GYM_PIECES: Record<PieceKind, GymPiece[]> = {
  cb: ['cb.lat', 'cb.row', 'cb.free'],
  mc: ['mc.legpress', 'mc.legext', 'mc.legcurl', 'mc.chest', 'mc.fly', 'mc.etc'],
};
export const PIECE_LABEL: Record<GymPiece, string> = {
  'cb.lat': '랫풀다운', 'cb.row': '시티드 로우', 'cb.free': '높이 조절 케이블',
  'mc.legpress': '레그프레스', 'mc.legext': '레그익스텐션', 'mc.legcurl': '레그컬',
  'mc.chest': '체스트프레스', 'mc.fly': '펙덱', 'mc.etc': '그 밖의 머신',
};
const ALL_PIECES = new Set<string>([...GYM_PIECES.cb, ...GYM_PIECES.mc]);
export const isPiece = (k: string): k is GymPiece => ALL_PIECES.has(k);

/**
 * 종목 → 그 종목을 할 수 있는 낱개 기구. 여기 없는 케이블 종목은 높이 조절 케이블('cb.free'),
 * 여기 없는 머신 종목(핵스쿼트 · 이너 타이 · 로우 머신 …)은 '그 밖의 머신'('mc.etc')으로 본다 —
 * 펙덱 하나만 없는 헬스장에서 다른 머신 종목까지 다 빠지지 않게(12/25 검수).
 */
const PIECE_OF: Record<string, GymPiece[]> = {
  latpull: ['cb.lat'], widelatpull: ['cb.lat'], closelatpull: ['cb.lat'], revlatpull: ['cb.lat'], onearmlatpull: ['cb.lat'], neutrallatpull: ['cb.lat'], vbarlatpull: ['cb.lat'],
  straightarmpull: ['cb.free', 'cb.lat'],
  cablerow: ['cb.row'], widecablerow: ['cb.row'], revcablerow: ['cb.row'], neutralcablerow: ['cb.row'],
  legpress: ['mc.legpress'], legext: ['mc.legext'],
  legcurl: ['mc.legcurl'], lyinglegcurl: ['mc.legcurl'], seatedlegcurl: ['mc.legcurl'],
  chestpressmc: ['mc.chest'], pecdeck: ['mc.fly'],
  // 12/26 넓힌 종목 — 나머지 케이블 · 머신은 위 규칙대로 '높이 조절 케이블' · '그 밖의 머신'
  onearmcablerow: ['cb.row', 'cb.free'], declinechestpressmc: ['mc.chest'], reversepecdeck: ['mc.fly'], legpresscalf: ['mc.legpress'],
};
function piecesOf(id: string, eq: readonly string[]): GymPiece[] {
  return PIECE_OF[id] ?? (eq.includes('cb') ? ['cb.free'] : eq.includes('mc') ? ['mc.etc'] : []);
}
const kindOf = (k: GymPiece): PieceKind => (k.startsWith('cb.') ? 'cb' : 'mc');

/** 이 종류에서 지금 있는 낱개 — 'cb' · 'mc' 가 있으면 전부 */
export function piecesHeld(kind: PieceKind, equip: readonly string[]): GymPiece[] {
  return equip.includes(kind) ? [...GYM_PIECES[kind]] : GYM_PIECES[kind].filter((k) => equip.includes(k));
}
/** 이 종류가 일부만 있나 */
export const isPartial = (kind: PieceKind, equip: readonly string[]): boolean =>
  !equip.includes(kind) && GYM_PIECES[kind].some((k) => equip.includes(k));

/** 낱개를 고친 새 목록 — 전부 켜면 'cb' · 'mc' 하나로 되돌린다 */
export function withPieces(equip: readonly string[], kind: PieceKind, held: readonly GymPiece[]): string[] {
  const rest = equip.filter((k) => k !== kind && !(GYM_PIECES[kind] as string[]).includes(k));
  const keep = GYM_PIECES[kind].filter((k) => held.includes(k));
  return keep.length === GYM_PIECES[kind].length ? [...rest, kind] : [...rest, ...keep];
}

/** 저장 규칙이 예전부터 받던 이름(2027-01-02 전) — 규칙이 아직 안 바뀌었을 때만 이것으로 줄여 올린다 */
const OLD_KIT = new Set<string>(['bb', 'db', 'mc', 'cb', 'sm', 'plate', 'band', 'bar', 'bench']);
/** 서버 프로필에 올릴 수 있는 이름(firestore.rules validProfile 의 equip 목록과 같다) */
const SERVER_KIT = new Set<string>([...OLD_KIT, ...ALL_PIECES, NO_RACK]);
/** 예전 이름만 — 낱개 이름과 '스쿼트랙 없음' 표시를 뺀다 */
export const serverEquip = (equip: readonly string[]): string[] => equip.filter((k) => OLD_KIT.has(k));
const only = <T extends { equip?: string[] }>(p: T, kit: ReadonlySet<string>): T =>
  (Array.isArray(p.equip) && p.equip.some((k) => !kit.has(k)) ? { ...p, equip: p.equip.filter((k) => kit.has(k)) } : p);
/** 서버에 올릴 프로필 */
export const fullProfile = <T extends { equip?: string[] }>(p: T): T => only(p, SERVER_KIT);
/** 저장 규칙이 예전 것일 때 올릴 프로필 */
export const serverProfile = <T extends { equip?: string[] }>(p: T): T => only(p, OLD_KIT);
/** 이 기기에서 더 자세히 고른 것(낱개 · 스쿼트랙 없음)이 들어 있나 */
const isDetail = (k: string): boolean => isPiece(k) || k === NO_RACK;
export const hasDetail = (p: { equip?: string[] }): boolean => Array.isArray(p.equip) && p.equip.some(isDetail);
/**
 * 서버에서 온 프로필에 이 기기의 낱개 선택을 다시 얹는다.
 * 같은 헬스장 설정일 때만(서버 목록 = 이 기기 목록에서 낱개를 뺀 것) — 다른 기기에서 바꿨으면 서버 값을 따른다.
 */
type Held = { env?: string; equip?: string[] } | null | undefined;
export function keepPieces<T extends { env?: string; equip?: string[] }>(server: T, local: Held): T {
  // 서버 값에 낱개가 들어 있으면 그것이 답이다(1/2 부터). 아래는 그 전에 저장했거나 예전 이름으로 줄여 올린 값
  if (server.env !== 'gym' || !Array.isArray(server.equip) || hasDetail(server)) return server;
  const b = [...new Set(server.equip)].sort().join('|');
  // 이 기기의 값 → 방금 서버에 올린 값(saving) 순서로 본다. 저장은 서버에 먼저 쓰고 기기 값을 나중에 바꾸는데,
  // 쓰자마자(오프라인이어도) 서버 구독이 낱개 빠진 값을 먼저 돌려준다 — 그때 기기에는 아직 옛 값뿐이다(12/25 검수)
  for (const l of [local, saving]) {
    if (!l || l.env !== 'gym' || !Array.isArray(l.equip) || !hasDetail(l)) continue;
    if ([...new Set(serverEquip(l.equip))].sort().join('|') === b) return { ...server, equip: [...l.equip] };
  }
  return server;
}
let saving: Held = null;
/** 서버에 올리기 직전에 부른다 — 낱개가 든 값이면 기억해 두고, 아니면 잊는다(authService 의 저장 두 곳) */
export function noteSaving(p: Held): void {
  saving = p && p.env === 'gym' && Array.isArray(p.equip) && hasDetail({ equip: p.equip }) ? { env: p.env, equip: [...p.equip] } : null;
}

/** 헬스장 기본(일반 헬스장 — 전부 있음) */
export const GYM_FULL: Kit[] = ['bb', 'rack', 'db', 'mc', 'cb', 'sm', 'plate', 'kb', 'band', 'bar', 'bench'];
/** 집에서 고르는 것 — 맨몸만이면 빈 배열 */
export const HOME_KIT: Kit[] = ['db', 'band', 'bar', 'bench'];
/** 기구를 묻기 전(예전 사용자)의 홈트 가정 — 예전 템플릿이 전제하던 덤벨 · 밴드 · 턱걸이바 · 벤치 */
export const HOME_LEGACY: Kit[] = ['db', 'band', 'bar', 'bench'];

export const KIT_LABEL: Record<Kit, string> = {
  bb: '바벨', db: '덤벨', mc: '머신', cb: '케이블', sm: '스미스', plate: '원판', band: '밴드',
  bar: '턱걸이바', bench: '벤치(또는 의자)', rack: '스쿼트랙', kb: '케틀벨', etc: '전용 도구',
};

/** eq 밖에서 더 필요한 받침 기구 */
const NEEDS: Record<string, ('bar' | 'bench' | 'rack')[]> = {
  // 바벨을 어깨 높이에서 받아야 하는 것(1/2). 벤치프레스는 벤치에 거치대가 붙어 있어 넣지 않는다
  backsquat: ['rack'], frontsquat: ['rack'], overheadsquat: ['rack'], zerchersquat: ['rack'], goodmorning: ['rack'],
  ohp: ['rack'], militarypress: ['rack'], pushpress: ['rack'], bradford: ['rack'], behindneckpress: ['rack'],
  rackpull: ['rack'], pinpress: ['rack'], barbellreverselunge: ['rack'],
  pullup: ['bar'], chinup: ['bar'], negativepullup: ['bar'], assistedpullup: ['bar'],
  hanginglegraise: ['bar'], hangingwiper: ['bar'], invertedrow: ['bar'],
  dbbench: ['bench'], incdbpress: ['bench'], incdbfly: ['bench'], dbfly: ['bench'], incdbcurl: ['bench'],
  inclinereardelt: ['bench'], benchdip: ['bench'], seateddbpress: ['bench'], hipthrust: ['bench'],
  bulgarian: ['bench'], stepup: ['bench'], boxsquat: ['bench'], lyingext: ['bench'], dragonflag: ['bench'],
  declinepushup: ['bench'], inclinepushup: ['bench'], concentrationcurl: ['bench'],
  hangingkneeraise: ['bar'], declinesitup: ['bench'],
  // 영상이 아직 없는 종목 넓힘(12/26, exercises.ts MORE)
  dbpullover: ['bench'], inclinecablefly: ['bench'], scappullup: ['bar'], muscleup: ['bar'], neckcurl: ['bench'], neckext: ['bench'],
  smithhipthrust: ['bench'], reversehyper: ['bench'], yraise: ['bench'], tatepress: ['bench'], toestobar: ['bar'], deadhang: ['bar'],
  // 도구 · 자세 변형 넓힘(12/30, exercises.ts MORE 끝)
  weightedpullup: ['bar'], weightedchinup: ['bar'], barbellstepup: ['bench', 'rack'], dbbulgarian: ['bench'], dbstepup: ['bench'],
  seatedlatraise: ['bench'], inclinehammer: ['bench'], seateddbcurl: ['bench'],
};

/** 이 사람이 가진 기구(맨몸 포함) */
export function kitOf(p: Pick<UserProfile, 'env' | 'equip'>): Set<string> {
  const list = Array.isArray(p.equip)
    ? p.env === 'gym'
      // 헬스장: 고른 것(GYM_KIT 중 남긴 것) + 헬스장이면 늘 있는 것(원판 · 케틀벨 · 턱걸이바 · 벤치). 썰매 · 배틀로프 같은 전용 도구(etc)는 있다고 보지 않는다.
      // 밴드는 늘 있다고 보지 않는다 — 덤벨 · 머신만 켠 작은 헬스장에 페이스풀(케이블 · 밴드)이 들어갔다(12/2 검수)
      // 케이블 · 머신이 일부만 있으면 낱개 이름('cb.lat' …)이 대신 들어 있다. 다 있으면 종류 이름과 낱개 전부를 같이 넣는다(canDo 가 낱개로 본다)
      ? [
        ...p.equip.filter((k) => (GYM_KIT as string[]).includes(k) || isPiece(k)),
        ...PIECE_KINDS.flatMap((kind) => (p.equip!.includes(kind) ? GYM_PIECES[kind] : [])),
        ...(hasRack(p.equip) ? ['rack'] : []),
        'plate', 'kb', 'bar', 'bench',
      ]
      : p.equip.filter((k): k is Kit => (HOME_KIT as string[]).includes(k))
    : p.env === 'gym' ? GYM_FULL : HOME_LEGACY;
  return new Set<string>(['bw', ...list]);
}

/** 두 프로필의 가진 기구가 같은가 — 낱개 하나만 달라도 다르다(요약 글은 둘 다 '머신 일부'로 같을 수 있다) */
export function sameKit(a: Pick<UserProfile, 'env' | 'equip'>, b: Pick<UserProfile, 'env' | 'equip'>): boolean {
  return [...kitOf(a)].sort().join('|') === [...kitOf(b)].sort().join('|');
}

/** 가진 기구로 이 종목을 할 수 있나 */
export function canDo(id: string, kit: Set<string>): boolean {
  const e = exById(id);
  if (!e) return false;
  if (!hasGear(id, e.eq, kit)) return false;
  return (NEEDS[id] ?? []).every((k) => kit.has(k));
}
/** 이 기구들로는 맨몸으로 하는 수밖에 없나(턱걸이바에 매달리는 것은 기구로 본다) */
export function isBare(id: string, kit: Set<string>): boolean {
  const e = exById(id);
  if (!e || (NEEDS[id] ?? []).includes('bar')) return false;
  const gear = e.eq.filter((q) => q !== 'bw' && q !== 'band');
  return e.eq.some((q) => q === 'bw' || q === 'band') && !(gear.length && hasGear(id, gear, kit));
}

/**
 * 작은 헬스장에서 '있다'고 고른 기구 하나하나와, 그것만 없을 때의 기구(kit) — 고른 기구가 한 주에 한 번은 나오는지 볼 때 쓴다(planner.useGear).
 * 케이블 · 머신은 다 있으면 하나로, 일부만 골랐으면 고른 낱개마다 하나씩. 일반 헬스장(빠진 것이 없다) · 홈트는 빈 목록.
 */
export function gymGear(p: Pick<UserProfile, 'env' | 'equip'>): { unit: string; without: Set<string> }[] {
  if (!isSmallGym(p)) return [];
  const eq = p.equip!;
  const kit = kitOf(p);
  const drop = (...ks: string[]) => new Set([...kit].filter((k) => !ks.includes(k)));
  // 몸 전체에 중요한 것부터 — 칸이 모자라면 뒤쪽이 밀린다
  const order = ['rack', 'cb.lat', 'mc.legpress', 'bb', 'sm', 'cb', 'mc', 'db', 'mc.chest', 'cb.row', 'cb.free', 'mc.legcurl', 'mc.legext', 'mc.fly', 'mc.etc'];
  return order.filter((u) => (u === 'rack' ? kit.has('rack') : eq.includes(u)))
    .map((unit) => ({ unit, without: unit === 'bb' ? drop('bb', 'rack') : unit === 'cb' || unit === 'mc' ? drop(unit, ...GYM_PIECES[unit]) : drop(unit) }));
}
/** AI 루틴에 같이 보내는 기구 — 작은 헬스장과 홈트만(일반 헬스장은 보낼 것이 없다). 서버가 아는 이름만 골라 글로 바꾼다 */
export const gearFor = (p: Pick<UserProfile, 'env' | 'equip'>): string[] | undefined =>
  (p.env === 'home' ? (Array.isArray(p.equip) ? [...kitOf(p)].filter((k) => k !== 'bw') : undefined) : isSmallGym(p) ? gymGear(p).map((g) => g.unit) : undefined);
/** 헬스장인데 빠진 기구가 있나 */
export const isSmallGym = (p: Pick<UserProfile, 'env' | 'equip'>): boolean =>
  p.env === 'gym' && Array.isArray(p.equip) && (GYM_KIT.some((k) => !p.equip!.includes(k)) || p.equip.includes(NO_RACK));

function hasGear(id: string, eq: readonly string[], kit: Set<string>): boolean {
  // 케이블 · 머신이 아닌 기구(바벨 · 덤벨 · 밴드 · 맨몸 …)로 할 수 있으면 된다
  if (eq.some((q) => q !== 'cb' && q !== 'mc' && kit.has(q))) return true;
  // 그 종목의 낱개 기구가 있으면 된다(종류가 다 있으면 kitOf 가 낱개를 전부 넣어 둔다)
  const pieces = piecesOf(id, eq);
  if (pieces.some((k) => kit.has(k))) return true;
  // 낱개가 없다. 그 종류를 일부만 고른 사람이면 고른 것이 답이다 —
  // 랫풀다운(케이블 · 머신)은 케이블에서 랫풀다운을 껐으면 머신이 다 있어도 넣지 않는다(12/25 검수)
  if (pieces.some((k) => GYM_PIECES[kindOf(k)].some((x) => kit.has(x)))) return false;
  // 그 종류가 통째로 없으면 예전 규칙대로: 다른 종류가 다 있으면 된다(케이블 없음 + 머신 있음 → 랫풀다운)
  return eq.some((q) => (q === 'cb' || q === 'mc') && kit.has(q));
}

/** 화면에 보여 줄 한 줄 요약 — '일반 헬스장' · '덤벨 · 밴드' · '맨몸만' */
export function kitSummary(p: Pick<UserProfile, 'env' | 'equip'>): string {
  if (!Array.isArray(p.equip)) return p.env === 'gym' ? '일반 헬스장' : '덤벨 · 밴드 · 턱걸이바 · 벤치';
  if (p.env === 'gym') {
    const eq = p.equip;
    const partial = PIECE_KINDS.filter((k) => isPartial(k, eq));
    const missing: Kit[] = GYM_KIT.filter((k) => !eq.includes(k) && !(partial as string[]).includes(k));
    // 바벨이 없으면 스쿼트랙 이야기는 하지 않는다
    if (eq.includes('bb') && !hasRack(eq)) missing.push('rack');
    const join = (ks: Kit[]) => ks.map((k) => t(KIT_LABEL[k])).join(' · ');
    const out = [
      ...(missing.length ? [t('{join} 없음', { join: join(missing) })] : []),
      ...(partial.length ? [t('{join} 일부', { join: join(partial) })] : []),
    ];
    return out.length ? out.join(', ') : '일반 헬스장';
  }
  const has = HOME_KIT.filter((k) => p.equip!.includes(k));
  return has.length ? has.map((k) => t(KIT_LABEL[k])).join(' · ') : '맨몸만';
}

export type { Place };
