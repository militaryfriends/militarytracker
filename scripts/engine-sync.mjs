#!/usr/bin/env node
/**
 * 체형 엔진을 서버(functions/src/engine/)로 복사한다.
 *
 * functions 는 따로 빌드되는 패키지라 src/ 를 import 할 수 없다. 서버가 저장된 입력으로 숫자를 다시
 * 계산해야 하므로(클라이언트 값을 믿지 않는다) 같은 코드를 복사본으로 둔다. 손으로 고치면 두 벌이
 * 어긋나므로 원본만 고치고 이 스크립트로 맞춘다.
 *
 *   npm run engine:sync           # 복사
 *   node scripts/engine-sync.mjs --check   # 복사본이 원본과 다르면 실패 (npm test 가 먼저 돌린다)
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'functions', 'src', 'engine');

/** 복사 대상 — 서로만 import 한다(React Native · Firebase 금지) */
const SOURCES = [
  'src/utils/bodyComp.ts',
  'src/utils/projection.ts',
  'src/utils/bodyAnalysis.ts',
  'src/data/archetypes.ts',
  'src/utils/allergy.ts',
  'src/utils/reach.ts',
  // 하루 목표 칼로리를 직접 정하기(1/1) — 앱과 프로젝트 식단이 같은 폭으로 본다
  'src/utils/ownKcal.ts',
  'src/utils/coachCare.ts',
  // 운동하다 아픈 까닭을 물었을 때 먼저 볼 자세(1/1) — 답은 서버가, 답 아래 버튼을 띄울지는 앱이 같은 규칙으로
  'src/utils/formPain.ts',
  'src/utils/moreFoods.ts',
  // 한마디 모음과 고르는 규칙(12/26) — 앱의 결석 알림과 코치의 의욕 답이 같은 것을 쓴다
  'src/data/quotes.ts',
  'src/utils/quotePick.ts',
  // 유산소 값 올리고 내리는 규칙(2027-01-01) — 코치가 유산소 화면과 같은 다음 값을 말하게
  'src/data/cardio.ts',
  'src/utils/cardioFit.ts',
  // 무게 올리는 규칙(1/3) — 앱이 다음 칸에 미리 넣어 두는 무게와 코치가 말하는 무게가 같게
  'src/utils/progression.ts',
  // 부대 식단 받기(2027-01-02) — 관리자 폰과 맥의 받기 명령이 같은 길로 받고, 서버가 같은 모양으로 읽는다
  'src/utils/messSheet.ts',
];

const byAbs = new Map(SOURCES.map((s) => [resolve(ROOT, s).replace(/\.ts$/, ''), basename(s, '.ts')]));

function render(src) {
  const abs = resolve(ROOT, src);
  const body = readFileSync(abs, 'utf8').replace(
    /(from\s+|import\s*\()(['"])(\.{1,2}\/[^'"]+)\2/g,
    (_, pre, q, spec) => {
      const target = byAbs.get(resolve(dirname(abs), spec).replace(/\.ts$/, ''));
      // 복사 대상 밖을 import 하면 서버에서 풀리지 않는다 — 조용히 넘기지 않는다
      if (!target) throw new Error(`${src}: 엔진 밖 파일을 import 합니다 (${spec})`);
      return `${pre}${q}./${target}${q}`;
    },
  );
  return `// 자동 복사본 — 직접 고치지 말 것. 원본: ${src}. 고친 뒤 npm run engine:sync\n${body}`;
}

const check = process.argv.includes('--check');
const stale = [];
mkdirSync(OUT, { recursive: true });
for (const src of SOURCES) {
  const out = join(OUT, basename(src));
  const next = render(src);
  const cur = existsSync(out) ? readFileSync(out, 'utf8') : null;
  if (cur === next) continue;
  if (check) stale.push(relative(ROOT, out));
  else {
    writeFileSync(out, next);
    console.log(`복사: ${src} → ${relative(ROOT, out)}`);
  }
}

if (check && stale.length) {
  console.error(`엔진 복사본이 원본과 다릅니다: ${stale.join(', ')}\n→ npm run engine:sync 를 실행하세요.`);
  process.exit(1);
}
if (check) console.log('엔진 복사본 일치');
