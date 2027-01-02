/**
 * 코치 프롬프트용 종목 목록 — src/data/exercises.ts → functions/src/coach/catalog.ts
 * 코치가 앱에 있는 종목 이름(자세 탭에 영상이 있는 것)으로만 추천하게 한다. 종목을 바꾸면 다시 돌린다:
 *   node scripts/gen-coach-catalog.cjs      (npm run coach:catalog)
 * 난이도 3(상급)은 뺀다 — 코치가 먼저 권할 종목이 아니다.
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const load = (f) => {
  const js = ts.transpileModule(fs.readFileSync(path.join(__dirname, f), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', js)(mod, mod.exports, require);
  return mod;
};
const mod = load('../src/data/exercises.ts');
// 무게 한 단계(kg) — 기구마다 다르다(src/utils/progression.ts)
const { suggestStep } = load('../src/utils/progression.ts').exports;
const { EX, STILLS, MORE, ALL_EX, PART_LABEL, PART_ORDER } = mod.exports;

const clean = (n) => n.replace(/\s*\((가슴|어깨|하체|삼두)\)/, '');
const lines = [];
for (const part of PART_ORDER) {
  const list = EX.filter((e) => e.part === part && e.lv <= 2);
  const bw = list.filter((e) => e.pl.includes('home') && e.eq.includes('bw'));
  const home = list.filter((e) => e.pl.includes('home') && !e.eq.includes('bw'));
  const gym = list.filter((e) => !e.pl.includes('home'));
  const names = (l) => [...new Set(l.map((e) => clean(e.n)))].join(', ');
  lines.push(`[${PART_LABEL[part]}] 맨몸: ${names(bw) || '-'} / 집(덤벨 · 밴드): ${names(home) || '-'} / 헬스장: ${names(gym) || '-'}`);
}
// 영상이 올라오면 권할 종목(2027-01-01 대표) — [부위, 0 맨몸 · 1 집 · 2 헬스장, id, 이름]. 서버가 버킷의 영상 목록을 보고 위 줄에 더한다(coach/catalogLive.ts)
const inEx = new Set(EX.map((e) => `${e.part}|${clean(e.n)}`));
const wait = [...STILLS, ...MORE].filter((e) => PART_ORDER.includes(e.part) && e.lv <= 2 && !inEx.has(`${e.part}|${clean(e.n)}`))
  .map((e) => [PART_LABEL[e.part], !e.pl.includes('home') ? 2 : e.eq.includes('bw') ? 0 : 1, e.id, clean(e.n)]);
// 종목 id → [이름, 세트, 목표 반복] — 서버가 기록(id)을 이름 · 처방과 함께 읽는다(12/14 종목별 추이). 상급 종목도 넣는다
// 회원이 직접 넣은 종목(영상이 아직 없는 것 포함, 12/26)의 기록도 이름으로 읽게 전부(ALL_EX). 위의 추천 목록은 영상 있는 종목(EX)만
const meta = Object.fromEntries(ALL_EX.map((e) => [e.id, [clean(e.n), e.s, e.r, e.rest >= 120 ? 1 : 0, suggestStep(e.eq)]]));
const body = `/**
 * 생성 파일 — 고치지 말 것. scripts/gen-coach-catalog.cjs 가 src/data/exercises.ts 에서 만든다.
 */
export const CATALOG = ${JSON.stringify(lines.join('\n'))};

/** 영상이 올라오면 CATALOG 에 더할 종목 — [부위, 0 맨몸 · 1 집 · 2 헬스장, id, 이름] */
export const CATALOG_WAIT: readonly (readonly [string, 0 | 1 | 2, string, string])[] = ${JSON.stringify(wait)};

/** 종목 id → [이름, 세트, 목표 반복(예: '8-12'), 상급이면 한 세트 더 하는 큰 종목이면 1, 무게 한 단계(kg, 0 = 올리라고 하지 않는다)] */
export const EX_META: Record<string, [string, number, string, 0 | 1, number]> = ${JSON.stringify(meta)};
`;
fs.writeFileSync(path.join(__dirname, '../functions/src/coach/catalog.ts'), body);
console.log(lines.join('\n'));
console.log(`\n${lines.join('\n').length}자`);
