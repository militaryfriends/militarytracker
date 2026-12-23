/**
 * 바코드 카메라 — 웹 · 타입 기준 파일. 웹에서는 쓰지 않는다(앱 전용).
 * 앱 구현은 BarcodeCamera.native.tsx — 카메라 모듈이 든 빌드에서만 켜진다.
 */
import type { ReactElement } from 'react';

export interface BarcodeCameraProps {
  /** 상품 바코드(EAN-13 · EAN-8 · UPC)를 읽을 때마다. 같은 번호가 이어서 와도 그대로 넘긴다 — 거르는 것은 부르는 쪽 */
  onCode: (code: string, type: string) => void;
  /** 읽기를 잠시 멈춘다(결과를 보여 주는 동안) */
  paused?: boolean;
}

/** 이 기기 · 빌드에서 바코드 카메라를 쓸 수 있는가 */
export const barcodeCameraAvailable = false;

/** 카메라 권한 — 웹은 언제나 없음 */
export function useBarcodePermission(): { granted: boolean; canAsk: boolean; ask: () => Promise<boolean> } {
  return { granted: false, canAsk: false, ask: async () => false };
}

export function BarcodeCamera(_props: BarcodeCameraProps): ReactElement | null {
  return null;
}
