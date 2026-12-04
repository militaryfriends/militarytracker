/**
 * 아바타 모델(.glb) 읽기 — 사진 맞추기 풀이용. three.js 없이 정점 · 삼각형 · 모프 변위만 꺼낸다(node 시험과 브라우저가 같은 코드).
 * 읽는 대상은 앱용 모델(avatar_{m|f}_native.glb): meshopt 압축이 없고 KHR_mesh_quantization(정규화 Int16)만 쓴다.
 * 노드는 이동 · 크기만 가진다(회전 · 부모 없음) — 다른 모양이면 멈춘다(모델을 바꿨을 때 조용히 틀리지 않게).
 */
export interface GlbMesh {
  name: string;
  /** 세계 좌표 (x 좌우 · y 위 · z 앞) — 정점 수 × 3 */
  pos: Float32Array;
  /** 삼각형 정점 번호 */
  idx: Uint32Array;
  /** 모프 이름 → 세계 좌표 변위(정점 수 × 3) */
  morph: Record<string, Float32Array>;
}

const SIZE: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NORM: Record<number, number> = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const COMPS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

export function parseGlb(buf: ArrayBuffer): GlbMesh[] {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('glb 가 아닙니다');
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const binStart = 20 + jsonLen + 8;
  const used: string[] = json.extensionsUsed ?? [];
  if (used.includes('EXT_meshopt_compression')) throw new Error('meshopt 압축 모델은 읽지 못합니다(앱용 _native.glb 를 쓰세요)');

  const read = (ai: number): { data: Float32Array; comps: number; count: number } => {
    const a = json.accessors[ai];
    const bv = json.bufferViews[a.bufferView];
    const size = SIZE[a.componentType];
    const comps = COMPS[a.type];
    const stride = bv.byteStride ?? size * comps;
    const start = binStart + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Float32Array(a.count * comps);
    const k = a.normalized ? NORM[a.componentType] : 0;
    for (let i = 0; i < a.count; i++) {
      for (let c = 0; c < comps; c++) {
        const o = start + i * stride + c * size;
        let v: number;
        switch (a.componentType) {
          case 5120: v = dv.getInt8(o); break;
          case 5121: v = dv.getUint8(o); break;
          case 5122: v = dv.getInt16(o, true); break;
          case 5123: v = dv.getUint16(o, true); break;
          case 5125: v = dv.getUint32(o, true); break;
          default: v = dv.getFloat32(o, true);
        }
        out[i * comps + c] = k ? Math.max(v / k, -1) : v;
      }
    }
    return { data: out, comps, count: a.count };
  };

  const out: GlbMesh[] = [];
  for (const node of json.nodes as { name?: string; mesh?: number; translation?: number[]; scale?: number[]; rotation?: number[]; matrix?: number[]; children?: number[] }[]) {
    if (node.mesh === undefined) continue;
    if (node.rotation || node.matrix || node.children) throw new Error('모델 노드 모양이 예상과 다릅니다(회전 · 행렬 · 자식)');
    const t = node.translation ?? [0, 0, 0];
    const s = node.scale ?? [1, 1, 1];
    const mesh = json.meshes[node.mesh];
    if (mesh.primitives.length !== 1) throw new Error('메시 조각이 하나가 아닙니다');
    const pr = mesh.primitives[0];
    const p = read(pr.attributes.POSITION);
    const pos = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) for (let c = 0; c < 3; c++) pos[i * 3 + c] = p.data[i * 3 + c] * s[c] + t[c];
    const ix = read(pr.indices);
    const idx = new Uint32Array(ix.count);
    for (let i = 0; i < ix.count; i++) idx[i] = ix.data[i];
    const names: string[] = mesh.extras?.targetNames ?? [];
    const morph: Record<string, Float32Array> = {};
    (pr.targets ?? []).forEach((tg: { POSITION: number }, ti: number) => {
      const d = read(tg.POSITION);
      const w = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) for (let c = 0; c < 3; c++) w[i * 3 + c] = d.data[i * 3 + c] * s[c];
      morph[names[ti] ?? `t${ti}`] = w;
    });
    out.push({ name: node.name ?? mesh.name ?? '', pos, idx, morph });
  }
  return out;
}
