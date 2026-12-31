/**
 * 구글 · 애플 버튼을 누른 뒤의 순서(12/28) — 화면(components/auth/SocialButtons.tsx)에서 떼어 두어 가짜 로그인으로 시험한다(__tests__/socialFinish1228.test.ts).
 *  누르는 순간 잠근다 → 동의한 적이 있으면 바로, 없으면 동의 시트 → 시트가 다 닫힌 뒤 한 번만 로그인 창을 띄운다
 *  → 안 되면 바로 풀고, 되면 화면이 바뀔 때까지 잠가 둔다
 */
export interface PressHost<K> {
  /** 이미 동의했나 */
  agreed: () => Promise<boolean>;
  /** 동의 시트를 연다(null 이면 닫는다) */
  sheet: (kind: K | null) => void;
  signIn: (kind: K) => Promise<void>;
  /** 도는 표시 · 다른 버튼 잠금(null 이면 푼다) */
  busy: (kind: K | null) => void;
  done: () => void;
  failed: (e: unknown) => void;
  /** 시트가 닫히기를 기다리는 시간의 끝 — 닫혔다는 신호(sheetClosed)가 안 와도 이만큼 뒤에는 시작한다. 0 이면 기다리지 않는다 */
  sheetMs: number;
  /** 로그인이 된 뒤 화면이 바뀔 때까지 잠가 두는 시간의 끝 */
  holdMs: number;
}

export function makePress<K>(h: PressHost<K>) {
  // 화면의 busy 는 다음 그림부터라 빠르게 두 번 누르면 로그인이 두 번 시작됐다 — 여기서 바로 잠근다
  let locked = false;
  let waiting: { kind: K } | null = null;
  let sheetTimer: ReturnType<typeof setTimeout> | undefined;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;

  const free = () => {
    locked = false;
    h.busy(null);
  };
  const go = async (kind: K) => {
    h.busy(kind);
    try {
      await h.signIn(kind);
    } catch (e) {
      free();
      h.failed(e);
      return;
    }
    h.done();
    // 계정 정보를 받는 1~3초 동안 바로 풀면 안 된 줄 알고 또 누른다
    holdTimer = setTimeout(free, h.holdMs);
  };
  /** 동의를 마친 로그인을 시작한다 — 두 신호(닫힘 · 시간)가 다 와도 한 번만 */
  const start = () => {
    const w = waiting;
    waiting = null;
    clearTimeout(sheetTimer);
    if (w) void go(w.kind);
  };

  return {
    /** 눌렀다 — 이미 하는 중이면 false */
    press(kind: K): boolean {
      if (locked) return false;
      locked = true;
      h.agreed().catch(() => false).then((yes) => { if (yes) void go(kind); else h.sheet(kind); });
      return true;
    },
    /** 동의했다 */
    agree(kind: K): void {
      waiting = { kind };
      h.sheet(null);
      if (h.sheetMs) sheetTimer = setTimeout(start, h.sheetMs);
      else start();
    },
    /** 시트가 다 닫혔다 */
    sheetClosed: start,
    /** 동의하지 않고 닫았다 */
    cancel(): void {
      locked = false;
      h.sheet(null);
    },
    /** 화면을 떠났다 — 기다리던 로그인을 시작하지 않는다 */
    leave(): void {
      waiting = null;
      clearTimeout(sheetTimer);
      clearTimeout(holdTimer);
    },
  };
}
