/**
 * 체중 기록으로 목표 몸에 닿은 날 한 번 뜨는 창(12/29). 글자 한 줄짜리 알림 창이라 결제 실패 창과 똑같이 생겼다는 검수를 받고 바꿨다.
 * 시작 몸과 지금 몸을 나란히, 그 사람이 실제로 한 것(체중 · 체지방 · 체크인 수 · 주)만 적는다. 체크인으로 닿으면 그 결과 화면이 말한다.
 */
import { Modal, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Text } from './Text';
import { CoachHead } from './CoachHead';
import { AvatarView } from './body/AvatarView';
import { coordOf } from './body/avatar3d/morph';
import { kg, pct1 } from './body/format';
import type { ProjectNow } from './body/progress';
import { usePopup } from '../stores/popupStore';
import { useAppLocked } from '../stores/lockStore';
import { toCell } from '../utils/bodyComp';
import type { BodyProject } from '../types';
import { colors, themed, useThemeMode } from '../theme';
import { PressableScale } from '../ui';
import { t } from '../i18n';

export interface Arrived { p: BodyProject; now: ProjectNow; /** 판정까지 받은 체크인 수 */ checkins: number }

export function ArrivedSheet({ at, onClose, onMore }: { at: Arrived | null; onClose: () => void; onMore: () => void }) {
  useThemeMode();
  const { width } = useWindowDimensions();
  const locked = useAppLocked();
  usePopup(!!at);
  if (!at) return null;
  const { p, now } = at;
  const sex = p.input.sex;
  const w = Math.round(Math.min(120, (Math.min(width - 32, 400) - 44 - 16) / 2));
  const b = p.baseline;
  const nowKg = now.nowComp.fmKg + now.nowComp.ffmKg;
  return (
    <Modal visible={!locked} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={s.scrim}>
        {/* 제목이 상자 밖(코치 옆)에 있어 뒤 화면의 100% 글자와 겹쳐 읽힌다 : 한 겹 더 어둡게 */}
        <View style={s.dim} />
        <View style={s.wrap} accessibilityViewIsModal>
          <CoachHead title="목표 몸에 도착했어요" />
          <View style={s.card}>
            <View style={s.pair}>
              <View style={s.col}>
                <AvatarView sex={sex} cell={toCell(sex, b.bfPct, b.nffmi)} coord={coordOf(sex, b.bfPct, b.nffmi)} own bfPct={b.bfPct} width={w} badge="시작" />
                <Text style={s.kg}>{kg(p.input.weightKg)}kg</Text>
                <Text style={s.bf}>{t('체지방 {pct1}%', { pct1: pct1(b.bfPct) })}</Text>
              </View>
              <View style={s.col}>
                <AvatarView sex={sex} cell={now.nowCell} coord={coordOf(sex, now.nowComp.bfPct, now.nowComp.nffmi)} own bfPct={now.nowComp.bfPct} width={w} badge="지금" />
                <Text style={s.kg}>{kg(nowKg)}kg</Text>
                <Text style={s.bf}>{t('체지방 {pct1}%', { pct1: pct1(now.nowComp.bfPct) })}</Text>
              </View>
            </View>
            <Text style={s.did}>{at.checkins > 0 ? t('{n}주 동안 체크인 {c}번. 여기까지 직접 만든 몸이에요.', { n: now.week, c: at.checkins }) : t('{n}주 동안 직접 만든 몸이에요.', { n: now.week })}</Text>
            <View style={s.row}>
              <PressableScale style={s.btn} onPress={onClose} accessibilityRole="button"><Text style={s.btnTxt}>닫기</Text></PressableScale>
              <PressableScale style={[s.btn, s.main]} onPress={onMore} accessibilityRole="button"><Text style={[s.btnTxt, s.mainTxt]}>내 변화 보기</Text></PressableScale>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = themed(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dim: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.bg, opacity: 0.92 },
  wrap: { width: '100%', maxWidth: 400 },
  card: { backgroundColor: colors.panel, borderRadius: 24, padding: 22, borderWidth: 1, borderColor: colors.line2 },
  pair: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  col: { alignItems: 'center' },
  kg: { fontSize: 20, fontWeight: '800', color: colors.ink, marginTop: 8, fontVariant: ['tabular-nums'] },
  bf: { fontSize: 13, color: colors.mid, marginTop: 2, fontVariant: ['tabular-nums'] },
  did: { fontSize: 14, lineHeight: 21, color: colors.ink, textAlign: 'center', marginTop: 16 },
  row: { flexDirection: 'row', gap: 10, marginTop: 18 },
  btn: { flex: 1, minHeight: 50, borderRadius: 999, borderWidth: 1.5, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  main: { backgroundColor: colors.ink },
  btnTxt: { fontSize: 15, fontWeight: '800', color: colors.ink },
  mainTxt: { color: colors.bg },
}));
