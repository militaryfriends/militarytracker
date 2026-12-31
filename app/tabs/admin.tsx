/**
 * 관리자 탭(2026-11-29) — 관리자 계정(users.role == 'admin')에게만 아래 탭 바에 보인다.
 * 예전에는 내 몸 › 설정 맨 아래에 숨어 있어 찾기 어려웠다. 관리자 기능은 여기에만 둔다.
 * 관리자가 아닌 계정이 주소로 들어오면 오늘 탭으로 돌려보낸다.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { PressableScale, PRESS_SCALE } from '../../src/ui';
import { Screen, TopBar, Body } from '../../src/components/ui';
import { showAlert } from '../../src/utils/alert';
import { useAuthStore } from '../../src/stores/authStore';
import { requireLatestOtaNow } from '../../src/services/appConfig';
import { setSocialTest, socialTestOn } from '../../src/services/socialTest';
import { socialParts } from '../../src/services/socialAuth';
import { t } from '../../src/i18n';

type Row = { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; sub: string; onPress: () => void };

export default function AdminTab() {
  useThemeMode();
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const [social, setSocial] = useState(false);
  useEffect(() => { void socialTestOn().then(setSocial); }, []);
  if (user && user.role !== 'admin') return <Redirect href="/tabs/home" />;

  function confirmOtaNow() {
    const uid = user?.uid;
    if (!uid) return;
    // 1.1.4 스토어 빌드에 든 옛 OtaUpdater 는 다시 켜기를 여러 번 불러 아이폰이 꺼질 수 있다(고침은 1.1.5 빌드부터). 새로 깐 앱의 첫 실행이 여기 걸린다(12/26)
    showAlert('코드푸시 모두 적용', '스토어 1.1.4를 새로 깐 아이폰은 이걸 누르면 가입하다가 앱이 꺼질 수 있습니다. 누르지 않아도 다음에 켤 때 새 버전이 적용되니, 급한 고침일 때만 누르세요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '그래도 적용', style: 'destructive',
        onPress: () => {
          requireLatestOtaNow(uid)
            .then(() => showAlert('적용했습니다', '켜져 있는 앱은 곧 새 코드를 받아 다시 열립니다. 이 기기도 새 코드가 있으면 바로 다시 열립니다.'))
            .catch(() => showAlert('저장하지 못했습니다', '네트워크를 확인하고 다시 시도해주세요.'));
        },
      },
    ]);
  }

  /** 구글 · 애플 로그인 버튼을 이 폰에서만 — 진짜 폰에서 로그인해 본 뒤에 모두에게 연다(src/config/social.ts) */
  function toggleSocial() {
    const can = socialParts();
    if (!social && !can.google && !can.apple) {
      showAlert('이 앱에는 로그인 부품이 없어요', '안드로이드는 새 빌드 (26), 아이폰은 스토어 1.1.4부터 시험할 수 있어요.');
      return;
    }
    const on = !social;
    void setSocialTest(on).then(() => {
      setSocial(on);
      showAlert(on ? '이 폰에서만 켰어요' : '껐어요', on
        ? '로그아웃하면 로그인 화면에 버튼이 보여요. 앱에 가입하지 않은 계정으로 눌러 보세요.'
        : '이 폰에서도 버튼이 안 보여요.');
    }).catch(() => showAlert('저장하지 못했습니다', '다시 한 번 눌러 주세요.'));
  }

  const groups: { label: string; rows: Row[] }[] = [
    {
      label: '앱 배포',
      rows: [{
        icon: 'cloud-download-outline',
        title: '방금 올린 코드푸시 모두 적용',
        sub: '급한 고침일 때만 누르세요. 켜져 있는 앱까지 새 코드를 받아 저절로 다시 열립니다(운동 중이면 끝난 뒤)',
        onPress: confirmOtaNow,
      }, {
        icon: 'arrow-up-circle-outline',
        title: '스토어 최신 버전 알림',
        sub: '스토어에 새 버전이 공개되면 버전 번호를 넣어요. 낮은 버전을 쓰는 사람에게 업데이트 창이 뜨고 스토어로 바로 가요',
        onPress: () => router.push('/profile/app-version'),
      }, {
        icon: 'barcode-outline',
        title: '바코드 읽기 시험',
        sub: '카메라 모듈이 든 새 빌드인지 확인해요. 상품 바코드를 비추면 번호가 보여요(아직 회원 화면에는 없어요)',
        onPress: () => router.push('/profile/scan-test'),
      }, {
        icon: social ? 'checkmark-circle' : 'log-in-outline',
        title: '구글 · 애플 로그인 시험',
        sub: social ? '이 폰에만 켜져 있어요. 누르면 꺼요' : '켜면 이 폰의 로그인 화면에만 버튼이 보여요. 회원에게는 안 보여요',
        onPress: toggleSocial,
      }],
    },
    {
      label: '회원',
      rows: [{
        icon: 'stats-chart-outline',
        title: '대기자 현황',
        sub: '누가 가입했고 누가 결제 수단까지 등록했는지, 무료 이용 · 해지 예약 · 유료 전환까지 한 명씩',
        onPress: () => router.push('/profile/waitlist-track'),
      }, {
        icon: 'people-outline',
        title: '대기자 명단 등록',
        sub: 'Tally CSV → 3개월 · 1개월 무료(결제 수단 등록 뒤)',
        onPress: () => router.push('/profile/waitlist'),
      }, {
        icon: 'chatbubble-ellipses-outline',
        title: '테스터 의견',
        sub: '의견 · 오류 보내기로 들어온 글 · 사진 · 기기 정보, 그리고 상태(새 의견 · 확인함 · 고침)와 메모',
        onPress: () => router.push('/profile/feedback-admin'),
      }],
    },
  ];

  return (
    <Screen>
      <TopBar title="관리자" />
      <Body tab>
        <Text style={s.lead}>{t('{v} · 관리자 계정은 구독 기능이 모두 열리고 코치 횟수 제한이 없습니다.', { v: user?.email ?? '' })}</Text>
        {groups.map((g) => (
          <View key={g.label}>
            <Text style={s.sectionLabel}>{g.label}</Text>
            {g.rows.map((r) => (
              <PressableScale key={r.title} scaleTo={PRESS_SCALE.card} style={s.row} onPress={r.onPress}
                accessibilityRole="button" accessibilityLabel={r.title}>
                <Ionicons name={r.icon} size={20} color={colors.mid} />
                <View style={{ flex: 1 }}>
                  <Text style={s.title}>{r.title}</Text>
                  <Text style={s.sub}>{r.sub}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </PressableScale>
            ))}
          </View>
        ))}
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  lead: { fontSize: 12.5, color: colors.muted, lineHeight: 18, marginTop: 4 },
  sectionLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, marginBottom: 10, marginTop: 22 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: colors.panel, borderRadius: 20, padding: 16,
    borderWidth: 1, borderColor: colors.line, marginBottom: 12,
  },
  title: { fontSize: 14, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 11.5, color: colors.muted, marginTop: 4, lineHeight: 18 },
}));
