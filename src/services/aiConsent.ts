/**
 * AI 기능 데이터 전송 동의 (Apple 5.1.2(i) — 외부 AI 로 개인 데이터를 보내기 전 명시적 동의).
 * AI 플랜 · 식단 · 코치 · 체크인 리포트를 처음 쓰는 순간 한 번 묻고, 계정별로 이 기기에 기억한다.
 * 거절하면 AI 를 부르지 않는다(플랜 · 식단은 기본 구성, 체크인은 템플릿 리포트, 코치는 안내 문장).
 * 거절은 기억하지 않는다 — 같은 흐름에서 거듭 묻지 않도록 1분만 기억하고, 그 뒤에 AI 를 다시 쓰면 또 묻는다.
 * 문구 · 전송 항목은 개인정보처리방침 3절(Anthropic 위탁)과 맞춘다.
 * 받는 회사 이름은 동의를 받는 네 곳(이 글 · 음식 사진 · 영양성분표 사진 · 식단 합계)에만 적는다. 애플은 '누구에게 보내는지'를 앱 안에서 밝히지 않으면 돌려보낸다(5.1.2(i), 12/31 심사 점검).
 * 제공사를 바꾸면 여기와 방침 3절을 같이 고친다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { auth } from './firebase';
import { showAlert } from '../utils/alert';
import { setDietPref } from './coachDiet';
import { t } from '../i18n';

// v2(12/14): 보내는 항목이 늘었다(인바디 · 허리 · 종목별 기록 · 가진 기구 · 코치 메모) — 예전에 동의한 사람에게도 한 번 다시 묻는다
const KEY = (uid: string) => `mt-ai-consent-v2:${uid}`;
const memo = new Map<string, boolean>();
let declinedAt = 0;
let pending: Promise<boolean> | null = null;

/** 동의 안내 글 — 렌더 때 부른다(파일 맨 위에서 t() 를 부르면 그때 언어에 묶인다) */
export const aiConsentText = () =>
  t('동의하지 않아도 AI 없이 기본 구성으로 쓸 수 있어요.\n\nAI 플랜 · 식단 · 코치 · 체크인 리포트는 밀리터리프렌즈의 운동 기준과 내 기록으로 만듭니다. 답을 만드는 과정에서 아래 정보가 외부 AI 서비스(Anthropic, 미국)로 전송됩니다.\n\n· 성별 · 나이 · 키 · 체중 · 목표\n· 체지방(추정) · 허리둘레 · 입력한 인바디(체지방률 · 골격근량)\n· 운동 기록 요약(종목별 무게 · 횟수 · 유산소 시간 · 경사 · 속도 · 힘든 정도) · 오늘 운동 상태(종목 · 휴식 · 시간 · 컨디션) · 가진 기구 · 식사 환경 · 알레르기\n· 코치에게 보낸 질문과 대화, 코치가 기억한 내용\n\n이메일 · 닉네임은 보내지 않으며, 전송된 정보는 답을 만드는 데에만 쓰입니다. 자세한 내용은 개인정보처리방침 3절에 있습니다.');

/** 이미 동의했는지(묻지 않고) */
export async function hasAiConsent(): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  if (memo.has(uid)) return memo.get(uid)!;
  const v = (await AsyncStorage.getItem(KEY(uid)).catch(() => null)) === 'yes';
  if (v) memo.set(uid, true);
  return v;
}

/** 동의했으면 true. 아직이면 안내를 띄우고 답을 기다린다. byHand: 사람이 [보내기]를 직접 눌렀다. 방금 거절했어도 다시 묻는다(12/30) */
export async function askAiConsent(byHand = false): Promise<boolean> {
  if (await hasAiConsent()) return true;
  if (!byHand && Date.now() - declinedAt < 60_000) return false;
  if (pending) return pending;
  const uid = auth.currentUser?.uid;
  if (!uid) return false;
  pending = new Promise<boolean>((resolve) => {
    showAlert('AI 기능 데이터 전송 동의', aiConsentText(), [
      { text: '동의하지 않음', style: 'cancel', onPress: () => { declinedAt = Date.now(); resolve(false); } },
      {
        text: '동의',
        onPress: () => {
          memo.set(uid, true);
          AsyncStorage.setItem(KEY(uid), 'yes').catch(() => {});
          resolve(true);
        },
      },
    ]);
  }).finally(() => { pending = null; });
  return pending;
}

/** 동의 철회 — MY › AI 데이터 전송 동의 */
export async function revokeAiConsent(): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  memo.set(uid, false);
  await AsyncStorage.removeItem(KEY(uid)).catch(() => {});
  // 식단 기록 보기도 함께 거둔다 — 다시 동의하면 처음처럼 묻는다(12/25)
  await setDietPref(uid, null);
  memo.delete(uid);
}
