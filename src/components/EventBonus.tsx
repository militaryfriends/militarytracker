/**
 * 이벤트로 더 받은 1개월(utils/eventBonus.ts) — 구독 화면의 상자. 아이폰은 여기서 App Store 확인 창을 열어야 받는다.
 * 무료라는 말 옆에는 늘 그 뒤의 값 · 자동 결제와 취소하는 때를 같이 적는다(Apple 3.1.2).
 */
import { Platform, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { PrimaryBtn } from './ui';
import { colors, themed, useThemeMode } from '../theme';
import { bonusAhead, bonusStep } from '../utils/eventBonus';
import { OFFER_LABEL } from '../utils/waitlistOffer';
import { fmtDate, t } from '../i18n';
import type { Subscription } from '../types';

const day = (iso: string) => fmtDate(iso, { month: 'long', day: 'numeric' });

export function EventBonus({ sub, pro, price, saving, busy, disabled, claim, onTake }: {
  sub: Subscription; pro: boolean;
  /** 프리미엄 월간의 스토어 값 */
  price: string;
  /** App Store 에서는 받았고 서버에 적는 중 */
  saving: boolean;
  busy: boolean; disabled: boolean;
  /** 아이폰에서 이미 쓰는 사람 — 코드를 치지 않고 이 버튼으로 받는다(utils/eventBonus.ts iosEvent) */
  claim: boolean;
  onTake: () => void;
}) {
  useThemeMode();
  const step = claim && pro ? 'tap' : bonusStep(sub, Platform.OS);
  if (sub.bonusFrom && pro) {
    return (
      <View style={s.box}>
        <Text style={s.title}>이벤트 1개월이 더해졌어요</Text>
        <Text style={s.txt}>{bonusAhead(sub)
          ? t('{a}부터 1개월이 더 무료예요.\n지금 취소하시면 그 1개월은 없어져요. {b} 하루 전까지만 취소하시면 결제되지 않으니 그대로 두셔도 돼요.', { a: day(sub.bonusFrom), b: day(sub.expiresAt!) })
          : t('{b}까지 결제 없이 쓰시면 돼요.', { b: day(sub.expiresAt!) })}</Text>
      </View>
    );
  }
  if (!step || step === 'start') return null;
  const end = sub.expiresAt && Date.parse(sub.expiresAt) > Date.now() ? day(sub.expiresAt) : null;
  if (step !== 'tap' || saving) {
    return (
      <View style={s.box}>
        <Text style={s.title}>{saving ? '이벤트 1개월을 받으셨어요' : '이벤트 1개월이 남아 있어요'}</Text>
        <Text style={s.txt}>{saving ? '날짜를 적는 중이에요. 잠시 뒤 다시 열면 보여요.'
          : step === 'resume' ? '구독을 취소해 두셔서 아직 못 더했어요. 스토어에서 구독을 다시 이어 쓰시면 저절로 더해져요.'
          : step === 'iphone' ? '구독을 시작하신 아이폰에서 이 화면을 여시면 받으실 수 있어요.'
          : '더하는 중이에요. 조금 뒤 다시 열면 날짜가 바뀌어 있어요.'}</Text>
      </View>
    );
  }
  return (
    <View style={s.box}>
      <Text style={s.title}>{claim ? '인스타 10만 이벤트, 1개월 더 받으세요' : '이벤트 1개월이 남아 있어요'}</Text>
      <Text style={s.txt}>{!end ? '지금 받으시면 오늘부터 1개월이 무료예요.'
        : t('{date}부터 1개월이 더 무료예요.\n오늘은 0원이고, 지금 기간도 그대로예요.', { date: end })}</Text>
      <PrimaryBtn label="1개월 더 받기" loading={busy} disabled={disabled} onPress={onTake} style={{ marginTop: 12 }} />
      <Text style={s.note}>{sub.status === 'canceled' ? 'App Store 확인 창에서 한 번만 눌러 주세요. 받으시면 취소가 풀려요.' : 'App Store 확인 창에서 한 번만 눌러 주세요.'}</Text>
      <Text style={[s.note, { marginTop: 2 }]}>{t('PREMIUM {wlLabel} 무료 뒤 매월 {price} 자동 결제\n끝나기 하루 전까지 취소하시면 결제되지 않아요', { wlLabel: OFFER_LABEL.m1, price })}</Text>
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  box: { borderWidth: 1, borderColor: colors.line2, borderRadius: 16, padding: 16, marginTop: 14 },
  title: { fontSize: 15, fontWeight: '800', color: colors.ink },
  txt: { fontSize: 14, color: colors.mid, lineHeight: 21, marginTop: 6 },
  note: { fontSize: 12, color: colors.muted, lineHeight: 18, marginTop: 10, textAlign: 'center' },
}));
