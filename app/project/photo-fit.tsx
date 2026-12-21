/**
 * 사진으로 내 몸 맞추기 — 정면 · 옆 사진 두 장으로 3D 몸의 체형 축(배 · 하체 · 골반)을 대신 맞춘다.
 * 웹: 화면 흐름(PhotoFitFlow)이 이 브라우저에서 바로 돈다. 앱(1.1.1 빌드부터): 같은 흐름을 웹뷰로 돌리고 결과만 받는다
 * (PhotoFitWebView.native.tsx). 어느 쪽이든 사진은 그 기기 안에서만 처리된다.
 * 바꾸는 것은 그림(profile.bodyShape)뿐 — 허리는 '내 몸 다시 계산'의 허리 칸에서 사용자가 확인해야 숫자에 들어간다.
 */
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, useThemeMode } from '../../src/theme';
import { Screen, TopBar, EmptyState, useSafeBack } from '../../src/components/ui';
import { useAppStore } from '../../src/stores/appStore';
import { useAuthStore } from '../../src/stores/authStore';
import { useOnboardDraft, DEFAULT_PROFILE } from '../../src/stores/onboardDraft';
import { saveProfile } from '../../src/services/authService';
import { withTimeout } from '../../src/services/workoutService';
import { showAlert } from '../../src/utils/alert';
import { useNowBody } from '../../src/components/body/nowBody';
import { PhotoFitFlow } from '../../src/components/body/PhotoFitFlow';
import { PhotoFitWebView, photoFitNative } from '../../src/components/body/PhotoFitWebView';
import { photoFit } from '../../src/services/photoFit';
import type { BodyShape, UserProfile } from '../../src/types';
import { getLang } from '../../src/i18n';
import { parseNum } from '../../src/utils/body';

export default function PhotoFitScreen() {
  const mode = useThemeMode();
  const router = useRouter();
  const back = useSafeBack('/project/fit');
  const insets = useSafeAreaInsets();
  const user = useAuthStore((st) => st.user);
  const patchUser = useAuthStore((st) => st.patchUser);
  const profile = useAppStore((st) => st.profile);
  const setProfile = useAppStore((st) => st.setProfile);
  const now = useNowBody();

  if (!photoFit.available && !photoFitNative) {
    return (
      <Screen>
        <TopBar title="사진으로 내 몸 맞추기" onBack={back} />
        <EmptyState text={'앱을 최신 버전으로 올리면 쓸 수 있어요.\n지금은 막대로 직접 맞출 수 있어요.'} cta="막대로 맞추기" onCta={() => router.replace('/project/fit')} />
      </Screen>
    );
  }
  if (!now || !profile || !user) {
    return (
      <Screen>
        <TopBar title="사진으로 내 몸 맞추기" onBack={back} />
        <EmptyState text={'먼저 내 몸을 계산해 주세요.\n키 · 체중을 넣으면 3D 몸이 만들어져요.'} />
      </Screen>
    );
  }
  // 쉼표 소수점('175,5')도 읽는다(7차 새3)
  const heightCm = parseNum(profile.height ?? '');

  async function save(shape: Required<BodyShape>) {
    if (!user || !profile) return;
    const next: UserProfile = { ...profile, bodyShape: shape };
    await withTimeout(saveProfile(user.uid, next));
    setProfile(next);
    patchUser({ profile: next });
    back();
  }
  /** 허리 칸에 추정값을 넣어 '내 몸 다시 계산'으로 — 거기서 사용자가 보고(고치고) 넘어가야 숫자가 바뀐다 */
  function recalc(cm: number) {
    if (!profile) return;
    useOnboardDraft.getState().reset({
      profile: { ...DEFAULT_PROFILE, ...profile, goal: profile.goal === 'habit' ? 'muscle' : profile.goal },
      waist: String(cm), pick: null, resume: 'body',
    });
    router.push('/project/new');
  }

  if (photoFit.available) {
    return (
      <PhotoFitFlow now={now} heightCm={heightCm} stored={profile.bodyShape} waistSaved={profile.waistCm ?? null}
        onBack={back} onSave={save} onRecalc={recalc} />
    );
  }
  // 앱 — 웹 화면이 제 머리글 · 버튼을 그린다. 위아래 안전 영역만 앱이 비운다
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <PhotoFitWebView
        params={{
          sex: now.sex, cell: now.cell, coord: now.coord, bfPct: now.bfPct, heightCm,
          stored: profile.bodyShape ?? null, waistSaved: profile.waistCm ?? null, theme: mode === 'light' ? 'light' : 'dark', lang: getLang(),
        }}
        onMessage={(m) => {
          if (m.type === 'back') back();
          else if (m.type === 'recalc') recalc(m.waistCm);
          else save(m.shape).catch(() => showAlert('오류', '저장에 실패했습니다. 잠시 후 다시 시도해주세요.'));
        }}
      />
    </View>
  );
}
