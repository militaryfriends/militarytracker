import { create } from 'zustand';
import { User } from '../types';

interface AuthState {
  user: User | null;
  /** onAuthStateChanged 첫 응답 + 프로필/플랜 복원까지 끝났는지 */
  isInitialized: boolean;
  /**
   * 로그인 직후 플랜·기록을 서버에서 받아오는 중.
   * 이 동안 홈·운동 탭은 "플랜 없음" 대신 로딩을 보여준다 — 빈 상태에서 루틴을 고르면 기존 플랜을 덮어쓴다.
   */
  hydrating: boolean;
  /**
   * 이 세션에서 서버 플랜을 확인했는지 — 그 전에는 '플랜 없음'을 보이지 않는다(검수 2).
   * 12/21 읽기에 실패하면 true 가 되지 않는다(실패를 '플랜 없음'으로 보이면 루틴을 골라 서버 플랜을 덮어쓴다). 세션이 다시 시도한다.
   */
  planChecked: boolean;
  setPlanChecked: (v: boolean) => void;
  /** 기기에 플랜이 없는데 서버 플랜 읽기에 실패했다(12/21) — 화면이 '불러오지 못했어요 · 다시 시도'를 보일 때 쓴다 */
  planError: boolean;
  setPlanError: (v: boolean) => void;
  setUser: (user: User | null) => void;
  patchUser: (patch: Partial<User>) => void;
  setInitialized: (initialized: boolean) => void;
  setHydrating: (v: boolean) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isInitialized: false,
  hydrating: false,
  planChecked: false,
  setPlanChecked: (planChecked) => set({ planChecked }),
  planError: false,
  setPlanError: (planError) => set({ planError }),
  setUser: (user) => set({ user }),
  patchUser: (patch) => set((s) => (s.user ? { user: { ...s.user, ...patch } } : {})),
  setInitialized: (isInitialized) => set({ isInitialized }),
  setHydrating: (hydrating) => set({ hydrating }),
}));
