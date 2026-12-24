/**
 * 비출 자리 장부(순수) — 화면 둘러보기가 밝힐 자리를 id 로 찾는다. RN 을 가져오지 않아 단위 테스트가 돈다.
 *
 * 벌(scope)마다 따로 적는다: 로그인을 다시 하거나 루틴 · 체크인 화면에서 '/tabs/…' 로 갈아타면 탭 화면이 두 벌 쌓일 수 있다.
 * 한 장부에 섞어 적으면 가려진 벌의 자리를 재거나, 위 벌이 사라질 때 아래 벌의 자리까지 지워진다(12/25 검수).
 */
export const spotKey = (scope: number, id: string): string => `${scope}/${id}`;

type SpotRef<T> = (v: T | null) => (() => void) | undefined;

export interface SpotBook<T> {
  /** ref 에 넣을 함수 — 같은 벌 · 같은 자리면 늘 같은 함수라 다시 그려도 떼었다 붙이지 않는다 */
  ref(scope: number, id: string): SpotRef<T>;
  get(scope: number, id: string): T | undefined;
}

export function spotBook<T>(changed: (key: string, on: boolean) => void): SpotBook<T> {
  const nodes = new Map<string, T>();
  const refs = new Map<string, SpotRef<T>>();
  return {
    ref(scope, id) {
      const key = spotKey(scope, id);
      let fn = refs.get(key);
      if (!fn) {
        fn = (v) => {
          if (!v) return undefined;
          nodes.set(key, v);
          changed(key, true);
          return () => {
            // 같은 자리가 새로 붙은 뒤에 옛것이 떨어질 수 있다 — 내 것일 때만 지운다
            if (nodes.get(key) !== v) return;
            nodes.delete(key);
            changed(key, false);
          };
        };
        refs.set(key, fn);
      }
      return fn;
    },
    get: (scope, id) => nodes.get(spotKey(scope, id)),
  };
}
