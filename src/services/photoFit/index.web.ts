/**
 * 사진으로 내 몸 맞추기 — 웹. 사진 속 사람 윤곽 따기는 segment.web.ts(사진은 이 브라우저 안에서만 처리한다).
 */
import { Asset } from 'expo-asset';
import type { Sex } from '../../utils/bodyComp';
import { buildFitMesh, type FitMesh } from '../../utils/photoFit/mesh';
import { overlay, segment } from './segment.web';
import type { PhotoFitApi } from './types';

const MESH_SRC: Record<Sex, number> = {
  male: require('../../../assets/avatar/avatar_m_native.glb'),
  female: require('../../../assets/avatar/avatar_f_native.glb'),
};

function pickPhoto(): Promise<Blob | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.style.display = 'none';
    let done = false;
    const finish = (f: Blob | null) => { if (done) return; done = true; input.remove(); resolve(f); };
    input.addEventListener('change', () => finish(input.files?.[0] ?? null));
    input.addEventListener('cancel', () => finish(null));
    document.body.appendChild(input);
    input.click();
  });
}

const meshes = new Map<Sex, Promise<FitMesh>>();
function loadMesh(sex: Sex): Promise<FitMesh> {
  let p = meshes.get(sex);
  if (!p) {
    p = (async () => {
      const res = await fetch(Asset.fromModule(MESH_SRC[sex]).uri);
      if (!res.ok) throw new Error('3D 몸을 불러오지 못했어요. 연결을 확인하고 다시 해 주세요.');
      return buildFitMesh(sex, await res.arrayBuffer());
    })();
    p.catch(() => meshes.delete(sex));
    meshes.set(sex, p);
  }
  return p;
}

export const photoFit: PhotoFitApi = {
  available: typeof document !== 'undefined' && typeof createImageBitmap === 'function',
  pickPhoto,
  segment,
  loadMesh,
  overlay,
  release: (url) => { if (url) URL.revokeObjectURL(url); },
};
export type { PhotoFitApi, PhotoKind, Segmented } from './types';
