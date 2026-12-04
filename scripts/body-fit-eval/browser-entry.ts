/** seg-loop.cjs 가 브라우저에 싣는 묶음 — 앱과 같은 분리 · 풀이 코드를 그대로 쓴다 */
import { buildFitMesh, posed } from '../../src/utils/photoFit/mesh';
import { morphOf } from '../../src/utils/photoFit/solve';
import { armsOut } from '../../src/utils/photoFit/raster';
import { waistCm } from '../../src/utils/photoFit/waist';
import { runPhotoFit } from '../../src/utils/photoFit/run';
import { maskBounds } from '../../src/utils/photoFit/photoMask';
import { frontAnchors, maskBox } from '../../src/utils/photoFit/features';
import { segment, overlay } from '../../src/services/photoFit/segment.web';
import { armsForward, renderPhoto } from './synthPhoto';

(globalThis as any).fitlab = { buildFitMesh, posed, morphOf, armsOut, armsForward, waistCm, runPhotoFit, maskBounds, frontAnchors, maskBox, segment, overlay, renderPhoto };
