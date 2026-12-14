/**
 * 코치 현황 — 몸 구성(체지방 · 인바디 · 허리 · 체크인). 순수 함수, Firestore 를 읽는 쪽은 context.ts.
 *
 * 숫자는 엔진(engine/bodyComp)과 회원이 넣은 측정값뿐이다. 엔진 값은 "엔진 계산 · 추정" 이라고 적고,
 * 인바디 변화에는 판정을 붙인다 — 숫자만 주면 모델이 1kg 안쪽 차이를 "근육이 빠졌다" 로 단정한다(12/14 점검).
 * 건강 앱(Apple 건강 · Health Connect) 체중은 부르는 쪽이 이미 뺐다 — 그 체중으로 만든 체지방도 AI 로 가지 않는다.
 */
import { updateComp, type BodyComp } from '../engine/bodyComp';

export interface InbodyIn {
  bfPct: number;
  smmKg?: number;
  /** YYYY-MM-DD */
  date: string;
}

export interface BodyIn {
  /** 마지막 내 몸 계산(bodyAnalyses) */
  analysis: { createdAt: string; heightCm: number; waistCm?: number; inbody?: InbodyIn; comp: BodyComp } | null;
  /** 진행 중인 프로젝트 */
  project: { id: string; startedAt: string; heightCm: number; baseline: BodyComp; waistCm?: number; inbody?: InbodyIn } | null;
  /** 체크인 — 최신이 앞 */
  checkins: {
    projectId: string; createdAt: string; date: string; monthIndex: number;
    waistCm?: number; inbody?: InbodyIn; comp?: BodyComp;
    /** 서버가 판정을 마친 것(reportId 있음)만 status 를 믿는다 */
    status?: 'ahead' | 'on' | 'behind' | null;
    expectedProgressPct?: number; measuredProgressPct?: number;
  }[];
}

const DAY = 86_400_000;
const r1 = (x: number) => Math.round(x * 10) / 10;
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** 11/2 */
const md = (d: string) => (/^\d{4}-\d{2}-\d{2}/.test(d) ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : d);
const STATUS_KO = { ahead: '계획보다 앞섬', on: '계획대로', behind: '계획보다 뒤처짐' } as const;

export const validComp = (c: unknown): c is BodyComp => {
  const x = c as BodyComp | null;
  return !!x && fin(x.bfPct) && fin(x.fmKg) && fin(x.ffmKg) && x.bfPct > 2 && x.bfPct < 70;
};
export const validInbody = (v: unknown): InbodyIn | undefined => {
  const x = v as InbodyIn | null;
  if (!x || !fin(x.bfPct) || x.bfPct < 3 || x.bfPct > 60 || typeof x.date !== 'string') return undefined;
  return { bfPct: x.bfPct, date: x.date.slice(0, 10), ...(fin(x.smmKg) && x.smmKg > 5 && x.smmKg < 80 ? { smmKg: x.smmKg } : {}) };
};

/** 체중(이미 정렬 · 걸러진) 중 since 뒤의 마지막 */
function lastAfter(weights: { t: number; kg: number }[], since: string): number | null {
  const s = Date.parse(since);
  const after = weights.filter((w) => w.t > s);
  return after.length ? after[after.length - 1].kg : null;
}

/**
 * 몸 구성 현황 줄. weights 는 오래된 것부터, { t: epoch ms, kg }.
 * 모르는 것은 "없음" 으로 적는다 — 모델이 없는 인바디를 지어내지 않게.
 */
export function bodyLines(b: BodyIn, weights: { t: number; kg: number }[], now: number): string[] {
  const out: string[] = [];

  // ① 지금 체지방률 — 앱의 내 몸 카드(nowBody · projectNow)와 같은 계산
  const pc = b.project ? b.checkins.filter((c) => c.projectId === b.project!.id) : [];
  let prev: BodyComp | null = null;
  let since = '';
  let height = 0;
  if (b.project && validComp(b.project.baseline)) {
    const last = pc.find((c) => validComp(c.comp));
    prev = last?.comp ?? b.project.baseline;
    since = last?.createdAt ?? b.project.startedAt;
    height = b.project.heightCm;
  } else if (b.analysis && validComp(b.analysis.comp)) {
    prev = b.analysis.comp;
    since = b.analysis.createdAt;
    height = b.analysis.heightCm;
  }
  if (prev && height > 100) {
    const tw = lastAfter(weights, since);
    const cur = tw ? updateComp(prev, height, tw) : prev;
    const base = prev.src === 'inbody'
      ? `인바디 기준${tw ? '에 그 뒤 체중 변화를 반영' : ''}`
      : prev.accuracy === 'good' || prev.accuracy === 'high' ? '키 · 체중 · 허리로 계산' : '키 · 체중으로 계산 — 허리나 인바디를 넣으면 더 정확';
    out.push(`지금 체지방률: 약 ${r1(cur.bfPct)}% (엔진 계산 · 추정, ${base})`);
  } else {
    out.push('지금 체지방률: 계산 기록 없음');
  }

  // ② 인바디 — 회원이 넣은 측정값. 두 번 이상이면 변화와 판정
  const seen = new Set<string>();
  const ib: InbodyIn[] = [];
  for (const v of [b.analysis?.inbody, b.project?.inbody, ...b.checkins.map((c) => c.inbody)]) {
    const x = validInbody(v);
    if (!x) continue;
    const k = `${x.date}|${x.bfPct}`;
    if (seen.has(k)) continue;
    seen.add(k);
    ib.push(x);
  }
  ib.sort((a, z) => a.date.localeCompare(z.date));
  const fmt = (x: InbodyIn) => `${md(x.date)} 체지방 ${r1(x.bfPct)}%${x.smmKg ? ` · 골격근 ${r1(x.smmKg)}kg` : ''}`;
  if (!ib.length) {
    out.push('인바디 기록: 없음');
  } else if (ib.length === 1) {
    out.push(`인바디 기록: ${fmt(ib[0])} (한 번만 잼 — 변화는 다음 측정과 비교해야 앎)`);
  } else {
    const a = ib[ib.length - 2];
    const z = ib[ib.length - 1];
    const days = Math.max(1, Math.round((Date.parse(z.date) - Date.parse(a.date)) / DAY));
    const parts: string[] = [];
    if (a.smmKg && z.smmKg) {
      const d = z.smmKg - a.smmKg;
      parts.push(Math.abs(d) < 1
        ? `골격근 ${d >= 0 ? '+' : '−'}${Math.abs(r1(d))}kg — 차이가 작아 측정 조건(수분 · 식사 · 시간)에 따라 달라질 수 있는 정도`
        : `골격근 ${d > 0 ? '+' : '−'}${Math.abs(r1(d))}kg — ${d > 0 ? '늘어남' : '줄어듦'}`);
    }
    const dbf = z.bfPct - a.bfPct;
    parts.push(`체지방 ${dbf >= 0 ? '+' : '−'}${Math.abs(r1(dbf))}%p`);
    out.push(`인바디 기록: ${fmt(a)} → ${fmt(z)} (${days}일 사이 · ${parts.join(' · ')})`);
  }

  // ③ 허리 — 처음과 마지막
  const waists: { d: string; cm: number }[] = [];
  if (b.analysis && fin(b.analysis.waistCm)) waists.push({ d: b.analysis.createdAt.slice(0, 10), cm: b.analysis.waistCm });
  else if (b.project && fin(b.project.waistCm)) waists.push({ d: b.project.startedAt.slice(0, 10), cm: b.project.waistCm });
  for (const c of [...pc].reverse()) if (fin(c.waistCm)) waists.push({ d: c.date || c.createdAt.slice(0, 10), cm: c.waistCm });
  waists.sort((a, z) => a.d.localeCompare(z.d));
  if (waists.length === 1) out.push(`허리: ${r1(waists[0].cm)}cm (${md(waists[0].d)})`);
  else if (waists.length > 1) {
    const a = waists[0];
    const z = waists[waists.length - 1];
    out.push(`허리: ${r1(a.cm)}cm (${md(a.d)}) → ${r1(z.cm)}cm (${md(z.d)})`);
  }

  // ④ 마지막 체크인 판정(서버가 판정한 것만)
  const judged = pc.find((c) => c.status && STATUS_KO[c.status]);
  if (judged) {
    const prog = fin(judged.measuredProgressPct) && fin(judged.expectedProgressPct)
      ? ` · 진행 ${Math.round(judged.measuredProgressPct)}%(예상 ${Math.round(judged.expectedProgressPct)}%)` : '';
    const ago = Math.floor((now - Date.parse(judged.createdAt)) / DAY);
    out.push(`마지막 체크인: ${md(judged.date || judged.createdAt)}(${ago}일 전, ${judged.monthIndex}개월째) — ${STATUS_KO[judged.status!]}${prog}`);
  }
  return out;
}
