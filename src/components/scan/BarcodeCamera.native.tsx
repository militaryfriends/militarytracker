/**
 * 바코드 카메라 — 앱(12/24). expo-camera 가 든 빌드에서만 켜진다.
 *
 * 같은 1.1.3 이라도 12/24 전에 만든 빌드에는 카메라 모듈이 없다. 그 빌드가 코드 푸시로 이 파일을 받아도 죽지 않게,
 * 모듈이 실제로 있을 때만(hasNativeCamera) require 한다. 없으면 barcodeCameraAvailable = false — 화면은 안내만 보인다.
 * 마이크 권한은 쓰지 않는다(app.json 에서 뺐다) — 사진 · 바코드만.
 */
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import type { ReactElement } from 'react';
import type * as ExpoCamera from 'expo-camera';
import { hasNativeCamera } from '../../utils/nativeBuild';
import type { BarcodeCameraProps } from './BarcodeCamera';

let mod: typeof ExpoCamera | null = null;
if (hasNativeCamera()) {
  try { mod = require('expo-camera') as typeof ExpoCamera; } catch { mod = null; }
}

export const barcodeCameraAvailable = !!mod;

/** 우리나라 상품에 붙는 것만 — QR 등은 읽지 않는다 */
const TYPES: ExpoCamera.BarcodeType[] = ['ean13', 'ean8', 'upc_a', 'upc_e'];

export function useBarcodePermission(): { granted: boolean; canAsk: boolean; ask: () => Promise<boolean> } {
  const [st, setSt] = useState<{ granted: boolean; canAsk: boolean }>({ granted: false, canAsk: !!mod });
  useEffect(() => {
    if (!mod) return;
    let alive = true;
    mod.Camera.getCameraPermissionsAsync()
      .then((r) => { if (alive) setSt({ granted: r.granted, canAsk: r.canAskAgain }); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  const ask = useCallback(async () => {
    if (!mod) return false;
    try {
      const r = await mod.Camera.requestCameraPermissionsAsync();
      setSt({ granted: r.granted, canAsk: r.canAskAgain });
      return r.granted;
    } catch {
      return false;
    }
  }, []);
  return { ...st, ask };
}

export function BarcodeCamera({ onCode, paused }: BarcodeCameraProps): ReactElement | null {
  if (!mod) return null;
  const { CameraView } = mod;
  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      facing="back"
      barcodeScannerSettings={{ barcodeTypes: TYPES }}
      onBarcodeScanned={paused ? undefined : (r) => { if (r?.data) onCode(String(r.data).trim(), String(r.type ?? '')); }}
    />
  );
}
