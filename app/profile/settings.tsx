/**
 * 설정 — 내 몸 탭 오른쪽 위 톱니에서 들어온다(11/27 배치 점검).
 * 내 몸 탭에는 몸 · 기록만 남기고, 가끔 만지는 것(구독 · 알림 · 화면 · AI 동의 · 계정)을 여기로 모았다.
 * 예전엔 내 몸 탭 아래로 9개 묶음이 이어져 로그아웃까지 화면 여러 장을 내려야 했다.
 */
import { Ionicons } from '@expo/vector-icons';
import { startTour } from '../../src/stores/guideStore';
import { useEffect, useMemo, useState } from 'react';
import { appleOnDelete, myLogin, revokeApple, revokeGoogle, revokeKr } from '../../src/services/socialAuth';
import { resetPassword } from '../../src/services/authService';
import { hiddenMail } from '../../src/utils/socialLogin';
import { Linking, StyleSheet, Switch, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { useRouter } from 'expo-router';
import { chooseTheme, colors, themed, useThemePref, useThemeMode, type ThemePref } from '../../src/theme';
import { Segmented, haptic, setHapticsEnabled, useHapticsEnabled, PressableScale, PRESS_SCALE, TYPE } from '../../src/ui';
import { Screen, TopBar, Body, useSafeBack } from '../../src/components/ui';
import { showAlert } from '../../src/utils/alert';
import { askSupport, kakaoCsNow } from '../../src/utils/contact';
import { webSwitch } from '../../src/ui/webSwitch';
import { NudgeSettings } from '../../src/components/NudgeSettings';
import { CallNameSetting } from '../../src/components/CallNameSetting';
import { setRestAwake, useRestAwake } from '../../src/services/restAwake';
import { setCoachHello, useCoachHello } from '../../src/stores/coachHello';
import { LanguagePicker } from '../../src/components/LanguagePicker';
import { useAppStore } from '../../src/stores/appStore';
import { kitSummary } from '../../src/data/equipment';
import { useAuthStore } from '../../src/stores/authStore';
import { logoutUser, deleteUserAccount } from '../../src/services/session';
import { closeMyFoods, forgetMyFoods } from '../../src/services/myFoods';
import { pushBeforeLogout } from '../../src/services/logoutSync';
import { allSynced, unsyncedOf } from '../../src/utils/unsynced';
import { discardHeldLogs, retryHeldLogs } from '../../src/services/sync';
import { heldOf } from '../../src/utils/pendingHold';
import { askAiConsent, hasAiConsent, revokeAiConsent } from '../../src/services/aiConsent';
import { loadDietPref, setDietPref, useDietPref } from '../../src/services/coachDiet';
import { useEntitlement } from '../../src/hooks/useEntitlement';
import { hasHomeWidget } from '../../src/services/homeWidget';
import { openStoreReview } from '../../src/services/storeReview';
import { openWithShot } from '../../src/services/feedbackShot';
import { PlanLock, PlanTag, PlanTags } from '../../src/components/PlanMark';
import { SUB_STATUS_LABEL, isProSub } from '../../src/utils/subscription';
import { LEGAL, PRIVACY_NEXT_FROM } from '../../src/config/entitlements';
import { manageSubscriptionUrl, openManageSubscription } from '../../src/services/billingService';
import { useLeave } from '../../src/components/LeaveSheet';
import {
  BioError, appLockOn, bioConfirm, bioName, bioOwner, bioSupport, disableBioLogin, enableBioLogin, forgetBioLocal, setAppLock,
  type BioSupport,
} from '../../src/services/biometric';
import { euRoOf } from '../../src/utils/josa';
import { t } from '../../src/i18n';
import { healthKind, useHealthStore } from '../../src/services/health';

const THEME_OPTIONS = [
  { value: 'system', label: '시스템' },
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
] as const satisfies readonly { value: ThemePref; label: string }[];
const LEGAL_SLOP = { top: 16, bottom: 16, left: 6, right: 6 };

export default function SettingsScreen() {
  useThemeMode();
  const themePref = useThemePref();
  const hapticsOn = useHapticsEnabled();
  const restAwakeOn = useRestAwake();
  const coachHello = useCoachHello();
  const router = useRouter();
  const goBack = useSafeBack('/tabs/my');
  const user = useAuthStore((s) => s.user);
  const profile = useAppStore((s) => s.profile);
  const bodyProject = useAppStore((s) => s.project);
  const resetAll = useAppStore((s) => s.resetAll);
  const { pro, sub, left, plan } = useEntitlement();
  const manageUrl = manageSubscriptionUrl(sub.source, sub.productId);
  const { leave, sheet: leaveSheet } = useLeave();

  // 로그아웃 전에 못 올린 것을 먼저 올려 보는 중(최대 약 9초)
  const [leaving, setLeaving] = useState(false);
  // 계정을 지우는 중 — 서버가 다 지우기까지 몇 초 동안 아무 표시가 없었다
  const [deleting, setDeleting] = useState(false);
  const login = myLogin();

  async function handleLogout() {
    if (leaving) return;
    const doLogout = async () => {
      // 내 음식(12/25) — 못 올린 것을 올려 보고 이 기기의 사본을 지운다. 연결이 없으면 남겨 두고 나간다(다시 로그인하면 쓴다)
      if (user?.uid) await Promise.race([closeMyFoods(user.uid).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
      try {
        await logoutUser();
      } catch {
        showAlert('오류', '로그아웃에 실패했습니다. 네트워크를 확인해주세요.');
        return;
      }
      resetAll();
      router.replace('/welcome' as never);
    };
    const uid = user?.uid;
    if (!uid) { void doLogout(); return; }
    // 7차 새1 — 운동 기록만 세던 경고를 넓혔다. 먼저 올려 보고, 남은 것을 센다.
    // 체중(오프라인 입력) · 고친 루틴 · 저장 안 된 내 몸 계산은 로그아웃하면 이 기기에서 지워진다 — 조용히 버리지 않고 알린다
    let rest = unsyncedOf(useAppStore.getState(), uid);
    if (!allSynced(rest)) {
      setLeaving(true);
      try {
        rest = await pushBeforeLogout(uid);
      } catch {
        rest = unsyncedOf(useAppStore.getState(), uid);
      } finally {
        setLeaving(false);
      }
    }
    if (allSynced(rest)) { void doLogout(); return; }
    const lost = [
      rest.weights > 0 ? t('체중 기록 {n}건', { n: rest.weights }) : null,
      rest.plan ? t('고친 루틴') : null,
      rest.analysis ? t('내 몸 계산 결과') : null,
    ].filter(Boolean).join(', ');
    const kept = [
      rest.logs > 0 ? t('운동 기록 {n}건', { n: rest.logs }) : null,
      rest.meals > 0 ? t('식단 기록 {n}건', { n: rest.meals }) : null,
    ].filter(Boolean).join(', ');
    const lines = [
      lost ? t('아직 서버에 올라가지 않았어요: {lost}. 지금 로그아웃하면 이 기기에서 지워져요. 인터넷에 연결한 뒤 다시 시도해 주세요.', { lost }) : '',
      kept ? t('기기에 남아 있다가 다시 로그인하면 자동으로 올라가요: {kept}.', { kept }) : '',
    ].filter(Boolean).join('\n\n');
    showAlert('동기화되지 않은 기록', lines, [
      { text: '취소', style: 'cancel' },
      { text: lost ? '그래도 로그아웃' : '로그아웃', style: lost ? 'destructive' : 'default', onPress: () => { void doLogout(); } },
    ]);
  }

  // 가입할 때와 같은 흐름을 처음부터 — 중간에 닫으면 아무것도 바뀌지 않는다
  function restartOnboarding() {
    const running = bodyProject?.status === 'active';
    showAlert(
      '온보딩 다시 하기',
      t('원하는 체형부터 다시 골라요. 끝까지 진행하면 루틴이 새로 정해지고, 운동 기록과 체중 기록은 그대로 남아요.{v}', { v: running ? ' 새 프로젝트를 시작하면 지금 진행 중인 프로젝트는 끝나요.' : '' }),
      [
        { text: '취소', style: 'cancel' },
        { text: '처음부터 하기', onPress: () => router.push('/project/new?restart=1') },
      ]
    );
  }

  // 애플로 가입한 사람이 애플 버튼이 없는 안드로이드에서도 같은 계정을 열게 — 재설정 메일로 비밀번호를 만들면 이메일로 로그인된다.
  // 비밀번호가 바뀌면 Firebase 가 다른 로그인을 모두 끝내므로 이 기기도 한 번 다시 로그인한다(12/28)
  function makePassword() {
    const { email } = login;
    showAlert(
      '비밀번호 만들기',
      [
        email,
        hiddenMail(email) ? t('Apple이 가려 준 주소예요. 메일은 원래 쓰시던 메일함으로 와요.') : '',
        t('메일에서 비밀번호를 만들면 다른 기기에서도 이 주소로 로그인할 수 있어요. 이 기기에서는 다시 로그인해야 해요.'),
      ].filter(Boolean).join('\n\n'),
      [
        { text: '취소', style: 'cancel' },
        {
          text: '메일 보내기',
          onPress: () => {
            resetPassword(email).then(
              () => showAlert('메일 발송', t('{target}으로 비밀번호 재설정 링크를 보냈습니다.\n메일함을 확인해주세요.', { target: email })),
              () => showAlert('발송 실패', '메일 발송에 실패했습니다. 잠시 후 다시 시도해주세요.'),
            );
          },
        },
      ],
    );
  }

  function confirmDelete() {
    // 스토어 구독은 계정을 지워도 스토어에 남아 계속 결제된다 — 먼저 해지하게 알리고 길을 연다(애플 심사 5.1.1(v), 12/25)
    const billing = !!manageUrl && isProSub(sub) && sub.status !== 'canceled';
    const warn = [
      billing ? t('계정을 지워도 스토어 구독은 끝나지 않고 계속 결제돼요. 먼저 구독을 해지해 주세요.') : '',
      t('운동 · 끼니 · 체중 기록과 플랜, 내 변화 프로젝트, 코치 대화가 모두 삭제되며 되돌릴 수 없습니다. 진행할까요?'),
      // 지우려는데 로그인 창이 또 떠서 놀라지 않게 미리 말한다
      appleOnDelete() ? t('삭제를 누르면 Apple 창이 한 번 더 떠요. Apple 계정 연결을 끊는 확인이에요.') : '',
    ].filter(Boolean).join('\n\n');
    showAlert(
      '계정 삭제',
      warn,
      [
        { text: '취소', style: 'cancel' },
        ...(billing ? [{ text: '구독 관리 · 해지', onPress: () => openManageSubscription(manageUrl) }] : []),
        {
          text: '삭제',
          style: 'destructive',
          onPress: async () => {
            // 되돌릴 수 없는 일 — 생체 인증이 되는 기기면 본인인지 한 번 더 본다(1.1.1 빌드부터)
            const sup = await bioSupport();
            if (sup.ok && !(await bioConfirm('계정 삭제 확인'))) return;
            const run = async () => {
              setDeleting(true);
              try {
                void revokeGoogle();
                // 서버(Admin SDK)가 지운다 — 재로그인 요구 없음
                await deleteUserAccount();
                await forgetBioLocal();
                if (user?.uid) await forgetMyFoods(user.uid, true);
                resetAll();
                router.replace('/welcome' as never);
              } catch {
                showAlert('삭제 실패', '계정 삭제에 실패했습니다. 네트워크를 확인하고 잠시 후 다시 시도해주세요.');
              } finally {
                setDeleting(false);
              }
            };
            // 네이버로 이어진 계정이면 네이버 창으로 확인받아 네이버 쪽 연결을 끊는다(카카오는 서버가 끊는다).
            // 못 끊었으면(창을 닫음 · 네이버 비밀번호를 잊음) 막지 않고 그대로 지울지 묻는다
            const naverThenRun = async () => {
              if (!(await revokeKr().catch(() => true))) {
                showAlert('네이버 연결', '네이버 연결을 끊지 못했어요. 그대로 계정을 삭제할까요?', [
                  { text: '취소', style: 'cancel' },
                  { text: '그대로 삭제', style: 'destructive', onPress: run },
                ]);
                setDeleting(false);
                return;
              }
              await run();
            };
            // 애플로 이어진 계정이면 애플 창으로 확인받아 애플 쪽 연결도 끊는다(애플 심사 5.1.1(v)). 못 끊었으면 네이버처럼 묻는다 —
            // 예전엔 애플 창을 닫으면 아무 말 없이 멈춰서, 지워졌는지 아닌지 알 수 없었다
            setDeleting(true);
            const why = await revokeApple();
            if (why === null) { await naverThenRun(); return; }
            showAlert('Apple 연결', t('Apple 연결을 끊지 못했어요. 그대로 계정을 삭제할까요?') + (why && ` (${why})`), [
              { text: '취소', style: 'cancel' },
              { text: '그대로 삭제', style: 'destructive', onPress: () => { void naverThenRun(); } },
            ]);
            setDeleting(false);
          },
        },
      ]
    );
  }

  return (
    <Screen>
      <TopBar title="설정" onBack={goBack} meta={user?.role === 'admin' ? '관리자' : undefined} />
      <Body>
        {/* 구독 */}
        <Text style={[s.sectionLabel, s.first]}>구독</Text>
        <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => router.push('/subscribe')} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <View style={s.subHead}>
              {plan === 'free' ? <Text style={s.subTitle}>무료 플랜</Text> : <PlanTag plan={plan} size={12} />}
            </View>
            <Text style={s.subSub}>
              {pro
                ? t('{SUB_STATUS_LABEL}{v}', { SUB_STATUS_LABEL: SUB_STATUS_LABEL[sub.status], v: left !== null ? t(' · {left}일 남음', { left }) : '' })
                : '운동 · 식단 기록은 무료, AI 추천은 구독이에요'}
            </Text>
            {plan === 'free' ? <PlanTags style={{ marginTop: 7 }} /> : null}
          </View>
          <Text style={s.subChev}>›</Text>
        </PressableScale>
        {manageUrl ? (
          <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => leave(manageUrl, sub)}
            accessibilityRole="link" accessibilityLabel={t('구독 관리 · 해지')}>
            <View style={{ flex: 1 }}>
              <Text style={s.subTitle}>구독 관리 · 해지</Text>
              <Text style={s.subSub}>{t('{v} 구독 화면에서 해지 · 결제 수단을 바꿉니다', { v: sub.source === 'ios' ? 'App Store' : 'Google Play' })}</Text>
            </View>
            <Text style={s.subChev}>›</Text>
          </PressableScale>
        ) : null}

        {/* 의견 · 오류 보내기(12/14 지인 테스트) — 글 · 사진이 관리자 탭 › 테스터 의견으로 */}
        <Text style={s.sectionLabel}>의견</Text>
        {/* 스토어 리뷰(12/29 대표) — 리뷰로 가는 곳은 여기 하나다(오늘 탭 오른쪽 위는 '의견') */}
        <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => { void openStoreReview(); }} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={s.subTitle}>스토어에 리뷰 쓰기</Text>
            <Text style={s.subSub}>써 보신 느낌을 남겨 주세요</Text>
          </View>
          <Text style={s.subChev}>›</Text>
        </PressableScale>
        <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => { void openWithShot(() => router.push('/profile/feedback?from=settings')); }} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={s.subTitle}>의견 · 오류 보내기</Text>
            <Text style={s.subSub}>이상하거나 불편한 점을 사진과 함께 알려 주세요</Text>
          </View>
          <Text style={s.subChev}>›</Text>
        </PressableScale>
        {/* 문의하기(12/26) : 카카오톡 채널이 열린 뒤 · 한국어 화면에만(utils/supportWay.ts). 결제 · 계정처럼 답이 필요한 일의 창구 */}
        {kakaoCsNow() ? (
          <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => askSupport('밀리터리트래커 문의')} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={s.subTitle}>문의하기</Text>
              <Text style={s.subSub}>결제 · 계정처럼 답이 필요한 일은 여기로</Text>
            </View>
            <Text style={s.subChev}>›</Text>
          </PressableScale>
        ) : null}

        {/* 운동(1/2) — 기구를 고치려고 설정부터 찾은 회원이 그냥 의견을 남겼다 */}
        {profile ? (
          <>
            <Text style={s.sectionLabel}>운동</Text>
            <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => router.push('/profile/edit?at=equip')} accessibilityRole="button">
              <View style={{ flex: 1 }}>
                <Text style={s.subTitle}>{profile.env === 'home' ? '집에 있는 기구' : '헬스장 기구'}</Text>
                <Text noTr style={s.subSub}>{[t(kitSummary(profile)), t('있는 기구로만 루틴을 짜요')].join(' · ')}</Text>
              </View>
              <Text style={s.subChev}>›</Text>
            </PressableScale>
          </>
        ) : null}

        {/* 결석 알림 — 쉴수록 세지는 알림(11/27) */}
        <Text style={s.sectionLabel}>알림</Text>
        <NudgeSettings />

        {/* 화면 · 진동 */}
        <Text style={s.sectionLabel}>화면</Text>
        {/* 위젯이 든 앱에서만(1.1.5~, 1/1) — 넣는 방법을 알려 주는 곳이 없었다 */}
        {hasHomeWidget() ? (
          <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => router.push('/profile/widget' as never)} accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={s.subTitle}>홈 화면 위젯</Text>
              <Text style={s.subSub}>앱을 열지 않아도 오늘 운동 · 남은 칼로리가 보이게</Text>
            </View>
            <Text style={s.subChev}>›</Text>
          </PressableScale>
        ) : null}
        <View style={s.card}>
          <LanguagePicker bare />
          <View style={s.gap} />
          <Text style={s.setTitle}>모드</Text>
          <Segmented<ThemePref>
            label="화면 모드"
            options={THEME_OPTIONS}
            value={themePref}
            onChange={chooseTheme}
          />
          {themePref === 'system' ? <Text style={s.setHint}>기기 설정을 따라 바뀝니다.</Text> : null}
          <View style={s.setRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.setTitle}>누를 때 진동</Text>
              <Text style={s.setSub}>휴식 끝 알림은 항상 울려요.</Text>
            </View>
            <Switch
              value={hapticsOn}
              onValueChange={(v) => {
                setHapticsEnabled(v);
                if (v) haptic.tap();
              }}
              // 모노: 켜면 글자색 판 위에 바탕색 손잡이 (iOS 기본 흰 손잡이는 다크에서 흰 판에 묻힌다)
              trackColor={{ false: colors.panel3, true: colors.ink }}
              thumbColor={hapticsOn ? colors.bg : '#FFFFFF'}
              {...webSwitch(colors.bg)}
              ios_backgroundColor={colors.panel3}
              accessibilityLabel={t('누를 때 진동')}
            />
          </View>
          {/* 코치가 먼저 말 걸기(12/29) — 끄면 저절로 뜨는 인사와 물음이 모두 멈춘다 */}
          <View style={s.setRow}>
            <View style={{ flex: 1 }}>
              <Text style={[s.setTitle, s.setOnly]}>코치가 먼저 말 걸기</Text>
            </View>
            <Switch
              value={coachHello}
              onValueChange={(v) => {
                setCoachHello(v);
                haptic.select();
              }}
              trackColor={{ false: colors.panel3, true: colors.ink }}
              thumbColor={coachHello ? colors.bg : '#FFFFFF'}
              {...webSwitch(colors.bg)}
              ios_backgroundColor={colors.panel3}
              accessibilityLabel={t('코치가 먼저 말 걸기')}
            />
          </View>
          <CallNameSetting />
          {/* 쉬는 동안 화면 켜 두기(12/24) — 세트마다 폰을 다시 풀지 않게. 규칙은 src/utils/restAwake.ts */}
          <View style={s.setRow}>
            <View style={{ flex: 1 }}>
              <Text style={[s.setTitle, s.setOnly]}>쉬는 동안 화면 켜 두기</Text>
            </View>
            <Switch
              value={restAwakeOn}
              onValueChange={(v) => {
                setRestAwake(v);
                haptic.select();
              }}
              trackColor={{ false: colors.panel3, true: colors.ink }}
              thumbColor={restAwakeOn ? colors.bg : '#FFFFFF'}
              {...webSwitch(colors.bg)}
              ios_backgroundColor={colors.panel3}
              accessibilityLabel={t('쉬는 동안 화면 켜 두기')}
            />
          </View>
          <PressableScale style={s.setRow} onPress={() => {
            // 설정을 닫고 '오늘'로 가서 처음부터 — 예전엔 이 화면 위에 말풍선이 떴다(12/25 대표). 둘러보기는 탭 위에만 그려진다
            startTour();
            router.dismissTo('/tabs/home');
          }}
            accessibilityRole="button">
            <View style={{ flex: 1 }}>
              <Text style={s.setTitle}>화면 사용법 다시 보기</Text>
              <Text style={s.setSub}>오늘 · 운동 · 코치 · 식단 · 내 몸 화면을 하나씩 다시 보여 드려요.</Text>
            </View>
            <Ionicons name="refresh" size={18} color={colors.mid} />
          </PressableScale>
        </View>

        <HealthRow />

        <SecurityRows />

        {/* AI 데이터 */}
        <Text style={s.sectionLabel}>AI 데이터</Text>
        <View style={s.card}>
          <AiConsentRow />
          <CoachDietRow />
        </View>
        <PressableScale scaleTo={PRESS_SCALE.card} style={[s.subRow, { marginTop: 12 }]} onPress={() => router.push('/profile/coach-memory')} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={s.subTitle}>코치가 기억하는 것</Text>
            <Text style={s.subSub}>대화에서 말한 아픈 곳 · 운동 시간을 보고 지울 수 있어요</Text>
          </View>
          <Text style={s.subChev}>›</Text>
        </PressableScale>

        {/* 정보 — 계산 근거 · 출처(Apple 1.4.1) */}
        <Text style={s.sectionLabel}>정보</Text>
        <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => router.push('/sources' as never)} accessibilityRole="button">
          <View style={{ flex: 1 }}>
            <Text style={s.subTitle}>계산 근거 · 출처</Text>
            <Text style={s.subSub}>칼로리 · 단백질 · 체지방 · 예상 변화가 나오는 식과 연구</Text>
          </View>
          <Text style={s.subChev}>›</Text>
        </PressableScale>

        <HeldLogsRow />

        {/* 계정 */}
        <Text style={s.sectionLabel}>계정</Text>
        <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={restartOnboarding} accessibilityRole="button"
          accessibilityLabel={t('온보딩 처음부터 다시 하기')}>
          <View style={{ flex: 1 }}>
            <Text style={s.subTitle}>온보딩 처음부터 다시 하기</Text>
            <Text style={s.subSub}>성별 · 키부터 몸 계산 · 프로젝트까지 다시 해요</Text>
          </View>
          <Text style={s.subChev}>›</Text>
        </PressableScale>

        {/* 관리자 기능은 아래 탭 '관리자'로 옮겼다(11/29) */}

        {login.ways.length ? <Text style={s.ways}>{t('로그인 방법: {ways}', { ways: login.ways.map((w) => t(w)).join(' · ') })}</Text> : null}
        {/* 애플이 가려 준 주소는 본인도 모른다 — 다른 기기에서 이메일로 로그인할 때 이 주소를 쓴다 */}
        {hiddenMail(login.email) ? <Text style={s.waysMail} selectable>{login.email}</Text> : null}
        {login.apple && login.email ? (
          <PressableScale style={s.makePw} haptic="select" onPress={makePassword} accessibilityRole="button">
            <Text style={s.legalLink}>다른 기기에서 쓸 비밀번호 만들기</Text>
          </PressableScale>
        ) : null}
        <PressableScale style={s.logoutBtn} onPress={() => { void handleLogout(); }} disabled={leaving || deleting} accessibilityRole="button">
          <Text style={s.logoutTxt}>{leaving ? '기록을 올리는 중…' : '로그아웃'}</Text>
        </PressableScale>
        <PressableScale style={s.deleteBtn} onPress={confirmDelete} disabled={leaving || deleting} dimDisabled={!deleting} accessibilityRole="button">
          {deleting ? <Text style={s.deleteTxt}>계정을 지우는 중…</Text> : <Text style={s.deleteTxt}>계정 삭제</Text>}
        </PressableScale>

        {/* 약관 · 방침 — 가입한 뒤에는 구독 화면에서만 열 수 있었다(12/25). 바뀌기 전에 앱에서도 알린다(방침 9절 '앱과 이 페이지') */}
        <View style={s.legalRow}>
          <PressableScale onPress={() => { void Linking.openURL(LEGAL.terms); }} hitSlop={LEGAL_SLOP} accessibilityRole="link">
            <Text style={s.legalLink}>이용약관</Text>
          </PressableScale>
          <Text style={s.legalDot}>·</Text>
          <PressableScale onPress={() => { void Linking.openURL(LEGAL.privacy); }} hitSlop={LEGAL_SLOP} accessibilityRole="link">
            <Text style={s.legalLink}>개인정보처리방침</Text>
          </PressableScale>
        </View>
        {Date.now() < PRIVACY_NEXT_FROM && <Text style={s.legalNext}>개인정보처리방침이 1월 9일부터 바뀌어요. 눌러서 미리 보세요.</Text>}
      </Body>
      {leaveSheet}
    </Screen>
  );
}

/**
 * 보안 — 생체 로그인 · 앱 잠금(1.1.1 빌드부터, 앱 전용). 얼굴 · 지문이 등록된 기기에서만 보인다.
 * 생체 로그인은 강한 생체 인증(지문 · Face ID)이 있는 기기만. 로그아웃해도 등록은 남는다.
 */
function SecurityRows() {
  useThemeMode();
  const uid = useAuthStore((st) => st.user?.uid);
  const [sup, setSup] = useState<BioSupport | null>(null);
  const [loginOn, setLoginOn] = useState(false);
  const [lockOn, setLockOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.all([bioSupport(), bioOwner(), appLockOn()]).then(([a, owner, lock]) => {
      if (!alive) return;
      setSup(a);
      setLoginOn(!!owner && owner.uid === uid);
      setLockOn(lock);
    }).catch(() => {});
    return () => { alive = false; };
  }, [uid]);
  if (!sup?.ok) return null;
  const name = bioName(sup.kind);

  async function toggleLogin(v: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (v) await enableBioLogin(); else await disableBioLogin();
      setLoginOn(v);
    } catch (e) {
      if (!(e instanceof BioError && e.code === 'cancel')) showAlert(v ? '켜지 못했어요' : '끄지 못했어요', e instanceof BioError ? e.message : '잠시 후 다시 해 주세요.');
    } finally {
      setBusy(false);
    }
  }
  async function toggleLock(v: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      // 켤 때도 끌 때도 본인 확인 — 남이 몰래 끄지 못하게
      if (!(await bioConfirm(v ? '앱 잠금을 켭니다' : '앱 잠금을 끕니다'))) return;
      await setAppLock(v);
      setLockOn(v);
    } finally {
      setBusy(false);
    }
  }
  const sw = (value: boolean, onValueChange: (v: boolean) => void, label: string) => (
    <Switch value={value} onValueChange={onValueChange} disabled={busy}
      trackColor={{ false: colors.panel3, true: colors.ink }} thumbColor={value ? colors.bg : '#FFFFFF'}
      {...webSwitch(colors.bg)} ios_backgroundColor={colors.panel3} accessibilityLabel={label} />
  );
  return (
    <>
      <Text style={s.sectionLabel}>보안</Text>
      <View style={s.card}>
        {sup.login ? (
          <View style={[s.setRow, s.setRowFirst]}>
            <View style={{ flex: 1 }}>
              <Text style={s.setTitle}>{t('{name}{v} 로그인', { name, v: euRoOf(name) })}</Text>
              <Text style={s.setSub}>로그아웃한 뒤 비밀번호 없이 다시 들어와요. 얼굴 · 지문 정보는 기기에만 있고 앱이나 서버로 오지 않습니다.</Text>
            </View>
            {sw(loginOn, toggleLogin, t('{name}{v} 로그인', { name, v: euRoOf(name) }))}
          </View>
        ) : null}
        <View style={[s.setRow, !sup.login && s.setRowFirst]}>
          <View style={{ flex: 1 }}>
            <Text style={s.setTitle}>앱 잠금</Text>
            <Text style={s.setSub}>{t('앱을 열 때와 5분 넘게 나갔다 돌아올 때 {name}{v} 확인해요. 운동 중에는 묻지 않습니다.', { name, v: euRoOf(name) })}</Text>
          </View>
          {sw(lockOn, toggleLock, '앱 잠금')}
        </View>
      </View>
    </>
  );
}

/** 연결 — 건강 앱(1.1.2 빌드부터, 앱 전용. 옛 빌드 · 웹에서는 안 보인다)과 다른 앱 기록 가져오기 */
function HealthRow() {
  useThemeMode();
  const router = useRouter();
  const uid = useAuthStore((st) => st.user?.uid);
  const linked = useHealthStore((st) => !!uid && st.on && st.uid === uid);
  const allowed = useEntitlement().can('health_sync');
  const on = linked && allowed;
  const name = healthKind === 'apple' ? t('Apple 건강') : 'Health Connect';
  const bring = (
    <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => router.push('/history/import' as never)} accessibilityRole="button">
      <View style={{ flex: 1 }}>
        <Text style={s.subTitle}>다른 앱 기록 가져오기</Text>
        <Text style={s.subSub}>플랜핏 · 번핏 · Hevy · 메모장에 적어 둔 운동</Text>
      </View>
      <Text style={s.subChev}>›</Text>
    </PressableScale>
  );
  if (!healthKind) return <><Text style={s.sectionLabel}>연결</Text>{bring}</>;
  return (
    <>
      <Text style={s.sectionLabel}>연결</Text>
      <PressableScale scaleTo={PRESS_SCALE.card} style={s.subRow} onPress={() => router.push('/profile/health')} accessibilityRole="button">
        <View style={{ flex: 1 }}>
          <Text style={s.subTitle}>{on ? t('{name} · 연결됨', { name }) : name}</Text>
          {!allowed ? <PlanLock style={{ marginTop: 3 }} /> : null}
          <Text style={s.subSub}>워치 · 체중계 기록 가져오기 · 끝낸 운동 보내기</Text>
        </View>
        <Text style={s.subChev}>›</Text>
      </PressableScale>
      {bring}
    </>
  );
}

/**
 * 올리지 못한 운동 기록(12/21 7회차 A · 통9) — 서버가 여러 번 거절해 자동 재시도에서 뺀 기록이 있을 때만 보인다.
 * 기록은 코드가 스스로 지우지 않는다: '다시 시도'는 한 번 더 올려 보고, '기기에서 지우기'는 확인 창을 거친 뒤에만.
 */
function HeldLogsRow() {
  useThemeMode();
  const uid = useAuthStore((st) => st.user?.uid);
  const pendingLogs = useAppStore((st) => st.pendingLogs);
  const rejects = useAppStore((st) => st.pendingRejects);
  const held = useMemo(() => heldOf(pendingLogs, rejects, uid), [pendingLogs, rejects, uid]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!uid || !held.length) return null;
  const n = held.length;
  const dates = [...new Set(held.map((l) => l.date))].sort().map((d) => d.slice(5).replace('-', '/')).join(' · ');

  async function retry() {
    if (!uid || busy) return;
    setBusy(true);
    setNote(null);
    try {
      const r = await retryHeldLogs(uid);
      if (r.left === 0) { haptic.success(); setNote(t('모두 올렸어요.')); }
      else if (r.offline) setNote(t('인터넷에 연결되지 않아 올리지 못했어요. 연결된 뒤 다시 시도해 주세요.'));
      else setNote(t('서버가 이번에도 받지 않았어요. 기록은 이 기기에 그대로 있어요.'));
    } catch {
      setNote(t('올리지 못했어요. 잠시 후 다시 시도해 주세요.'));
    } finally {
      setBusy(false);
    }
  }

  function askDiscard() {
    showAlert(
      '기기에서 지울까요?',
      t('서버에 올라가지 않은 운동 기록 {n}건을 이 기기에서 지워요. 지우면 되돌릴 수 없어요.', { n }),
      [
        { text: '취소', style: 'cancel' },
        {
          text: '지우기',
          style: 'destructive',
          onPress: () => {
            if (!uid) return;
            discardHeldLogs(uid);
            setNote(null);
          },
        },
      ],
    );
  }

  return (
    <>
      <Text style={s.sectionLabel}>운동 기록</Text>
      <View style={s.card}>
        <Text style={s.setTitle}>{t('올리지 못한 기록 {n}건', { n })}</Text>
        <Text style={s.setSub}>{t('서버가 여러 번 받지 않아 자동으로 다시 올리지 않아요. 기록은 이 기기에 남아 있어요. ({dates})', { dates })}</Text>
        {note ? <Text style={s.heldNote} accessibilityLiveRegion="polite">{note}</Text> : null}
        <View style={s.heldRow}>
          <PressableScale style={[s.heldBtn, s.heldGhost]} onPress={askDiscard} disabled={busy} accessibilityRole="button"
            accessibilityLabel={t('올리지 못한 기록 기기에서 지우기')}>
            <Text style={s.heldGhostTxt}>기기에서 지우기</Text>
          </PressableScale>
          <PressableScale style={[s.heldBtn, s.heldMain]} onPress={() => { void retry(); }} disabled={busy} accessibilityRole="button"
            accessibilityLabel={t('올리지 못한 기록 다시 시도')}>
            <Text style={s.heldMainTxt}>{busy ? '올리는 중…' : '다시 시도'}</Text>
          </PressableScale>
        </View>
      </View>
    </>
  );
}

/** AI 데이터 전송 동의 — 켜면 동의 안내, 끄면 철회(다음 AI 사용 때 다시 묻는다) */
function AiConsentRow() {
  useThemeMode();
  const [on, setOn] = useState(false);
  // 로그인 복원이 끝난 뒤에 다시 읽는다 — 이 화면을 바로 열면(웹 새로고침) 계정을 알기 전이라 꺼진 것으로 보였다
  const uid = useAuthStore((st) => st.user?.uid);
  useEffect(() => { hasAiConsent().then(setOn); }, [uid]);
  return (
    <View style={s.consentRow}>
      <View style={{ flex: 1 }}>
        <Text style={s.setTitle}>AI 기능 데이터 전송 동의</Text>
        <Text style={s.setSub}>켜면 내 기록으로 AI 플랜 · 식단 · 코치 · 체크인 리포트를 만들어요. 끄면 AI 없이 기본 구성으로 써요.</Text>
      </View>
      <Switch
        value={on}
        onValueChange={(v) => {
          if (v) askAiConsent().then(setOn);
          else revokeAiConsent().then(() => setOn(false));
        }}
        trackColor={{ false: colors.panel3, true: colors.ink }}
        thumbColor={on ? colors.bg : '#FFFFFF'}
        {...webSwitch(colors.bg)}
        ios_backgroundColor={colors.panel3}
        accessibilityLabel={t('AI 기능 데이터 전송 동의')}
      />
    </View>
  );
}

/** 코치가 식단 기록 보기(12/25) — 코치 탭에서 한 번 물어본 뒤에만 보인다(서버 스위치가 꺼져 있으면 묻지 않으니 이 줄도 없다) */
function CoachDietRow() {
  useThemeMode();
  const uid = useAuthStore((st) => st.user?.uid);
  const pref = useDietPref(uid);
  useEffect(() => { void loadDietPref(uid); }, [uid]);
  if (pref === null) return null;
  const on = pref === 'yes';
  return (
    <View style={[s.consentRow, s.consentNext]}>
      <View style={{ flex: 1 }}>
        <Text style={s.setTitle}>코치가 식단 기록 보기</Text>
        <Text style={s.setSub}>켜면 오늘과 지난 7일에 먹은 칼로리 · 단백질 · 나트륨 합계를 목표와 견줘 답해요. 이 합계는 외부 AI 서비스(Anthropic, 미국)로 보내고, 음식 이름은 보내지 않아요.</Text>
      </View>
      <Switch
        value={on}
        onValueChange={(v) => { void setDietPref(uid, v ? 'yes' : 'no'); }}
        trackColor={{ false: colors.panel3, true: colors.ink }}
        thumbColor={on ? colors.bg : '#FFFFFF'}
        {...webSwitch(colors.bg)}
        ios_backgroundColor={colors.panel3}
        accessibilityLabel={t('코치가 식단 기록 보기')}
      />
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  sectionLabel: { ...TYPE.label, color: colors.muted, marginBottom: 10, marginTop: 18 },
  first: { marginTop: 6 },
  card: {
    backgroundColor: colors.panel, borderRadius: 22, padding: 18,
    borderWidth: 1, borderColor: colors.line, marginBottom: 4,
  },
  setTitle: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 10 },
  gap: { height: 18 },
  setHint: { fontSize: 11.5, color: colors.muted, marginTop: 8 },
  setRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    borderTopWidth: 1, borderTopColor: colors.line, marginTop: 16, paddingTop: 14,
  },
  // 카드의 첫 줄 — 위 구분선 없이(보안 카드 첫 줄 위에 선이 하나 더 있었다, 12/23)
  setRowFirst: { borderTopWidth: 0, marginTop: 0, paddingTop: 0 },
  consentRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  consentNext: { borderTopWidth: 1, borderTopColor: colors.line, marginTop: 16, paddingTop: 14 },
  setSub: { fontSize: 11.5, color: colors.muted, lineHeight: 17, marginTop: -6 },
  /** 설명 없는 줄 — 이름만으로 뜻이 통한다 */
  setOnly: { marginBottom: 0 },

  subRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.panel, borderRadius: 20, padding: 16,
    borderWidth: 1, borderColor: colors.line, marginBottom: 12,
  },
  // 좁은 폰 + 큰 글자에서 배지가 카드 끝 › 위로 겹쳐 나갔다(12/24) — 자리가 없으면 배지를 아랫줄로
  subHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  subTitle: { fontSize: 14, fontWeight: '700', color: colors.ink },
  subSub: { fontSize: 11.5, color: colors.muted, marginTop: 4, lineHeight: 18 },
  subChev: { fontSize: 20, color: colors.muted },

  heldNote: { fontSize: 12, color: colors.mid, lineHeight: 18, marginTop: 10 },
  heldRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  heldBtn: { flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  heldGhost: { borderWidth: 1, borderColor: colors.line2 },
  heldGhostTxt: { fontSize: 13, fontWeight: '600', color: colors.mid },
  heldMain: { backgroundColor: colors.accent },
  heldMainTxt: { fontSize: 13, fontWeight: '700', color: colors.onAccent },
  ways: { fontSize: 12.5, color: colors.muted, textAlign: 'center', marginTop: 10 },
  waysMail: { fontSize: 12.5, color: colors.muted, textAlign: 'center', marginTop: 2 },
  makePw: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  logoutBtn: {
    borderWidth: 1, borderColor: colors.line2, marginTop: 14,
    borderRadius: 14, paddingVertical: 14, alignItems: 'center',
  },
  logoutTxt: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  deleteBtn: { paddingVertical: 16, alignItems: 'center' },
  deleteTxt: { color: colors.wrong, fontSize: 12.5, fontWeight: '600' },
  legalRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, marginTop: 6, minHeight: 32 },
  legalLink: { fontSize: 12, color: colors.mid, textDecorationLine: 'underline' },
  legalDot: { color: colors.muted },
  legalNext: { fontSize: 12, color: colors.muted, textAlign: 'center', lineHeight: 18 },
}));
