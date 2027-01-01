/**
 * 대기자 명단 CSV 읽기 — 순수 계산. 관리자 › 대기자 명단 등록(app/profile/waitlist.tsx)에서 옮겨 왔다(2027-01-01, 시험하려고).
 */
export interface WaitRow { email?: string; phone?: string; days: number }

/** UTF-8 이 아니면 엑셀 한국어 저장(CP949)으로 읽는다 */
export function decodeCsv(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('euc-kr').decode(buf);
  }
}

/** 따옴표 · 줄바꿈이 든 칸까지 읽는 작은 CSV 파서 */
export function parseCsv(text: string, /** 나누는 글자 — 안 주면 쉼표와 탭 */ sep?: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (sep ? c === sep : c === ',' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) out.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) out.push(row);
  return out;
}

/** 첫 줄의 칸 이름으로 이메일 · 휴대폰 · 신청일을 찾는다. 기준일(한국 시각 그날 끝)까지 신청 = 90일, 이후 = 30일 */
export function toRows(text: string, cutoff: string): { rows: WaitRow[]; long: number; short: number } {
  const table = parseCsv(text.trim());
  if (table.length < 2) return { rows: [], long: 0, short: 0 };
  const head = table[0].map((h) => h.trim().toLowerCase());
  const col = (...keys: string[]) => head.findIndex((h) => keys.some((k) => h.includes(k)));
  const ei = col('이메일', 'email');
  const pi = col('휴대폰', '전화', 'phone');
  const ti = col('submitted', '제출', '신청일', 'created');
  const cut = Date.parse(`${cutoff}T23:59:59+09:00`);
  let long = 0;
  let short = 0;
  const rows = table.slice(1).map((r) => {
    const at = ti >= 0 ? Date.parse(String(r[ti] ?? '').trim().replace(' ', 'T')) : NaN;
    const days = Number.isFinite(cut) && Number.isFinite(at) && at > cut ? 30 : 90;
    return {
      email: ei >= 0 ? r[ei]?.trim() || undefined : undefined,
      phone: pi >= 0 ? r[pi]?.trim() || undefined : undefined,
      days,
    };
  }).filter((r) => r.email || r.phone);
  for (const r of rows) { if (r.days === 90) long++; else short++; }
  return { rows, long, short };
}
