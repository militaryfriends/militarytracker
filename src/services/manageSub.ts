/**
 * [구독 관리 · 해지] · [취소하기]를 누른 사람을 스토어 구독 화면으로 보낸다.
 * 출시가(월 9,900원)로 쓰는 사람에게는 그 전에 **딱 한 번**, 해지했다가 다시 시작하면 오른 가격이라는 것을 알린다(12/26 대표).
 *  · 막지 않는다: 채운 버튼은 '구독 화면 열기'다. 같은 사람에게 두 번 띄우지 않고, 값을 못 받거나 늦으면 그냥 연다.
 *    해지를 어렵게 하거나 거듭 말리는 화면은 전자상거래법(제21조의2)도 막고, '불편하시면 바로 취소'라는 우리 약속과도 어긋난다.
 *  · 계정을 지우는 길(설정 › 계정 삭제)에서는 띄우지 않는다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { keepPriceOf } from '../config/entitlements';
import { fmtDate, t } from '../i18n';
import type { Subscription } from '../types';
import { showAlert } from '../utils/alert';
import { getOfferings, openManageSubscription } from './billingService';
import { auth } from './firebase';
import { localDate } from './workoutService';

const seenKey = (uid: string) => `mt-keep-price-seen:${uid}`;
/** 스토어 값을 기다리는 가장 긴 시간 — 해지하러 온 사람을 세워 두지 않는다 */
const WAIT_MS = 1200;

let busy = false;
export async function openManage(url: string, sub: Subscription): Promise<void> {
  const uid = auth.currentUser?.uid;
  // 이미 해지한 사람 · 출시가 상품이 아닌 사람은 바로
  if (!uid || sub.status === 'canceled' || !(sub.productId ?? '').startsWith('mt_pro_monthly')) { openManageSubscription(url); return; }
  if (busy) return;
  busy = true;
  try {
    const seen = await AsyncStorage.getItem(seenKey(uid)).catch(() => '1');
    const list = seen ? null : await Promise.race([
      getOfferings().catch(() => null),
      new Promise<null>((res) => { setTimeout(() => res(null), WAIT_MS); }),
    ]);
    const keep = list ? keepPriceOf(sub.productId, list, localDate()) : null;
    if (!keep) { openManageSubscription(url); return; }
    await AsyncStorage.setItem(seenKey(uid), '1').catch(() => {});
    const { now, price } = keep;
    showAlert(
      t('이어 쓰시면 월 {price}원 그대로예요', { price: now }),
      keep.raised
        ? t('지금 새로 시작하는 분은 월 {price}원이에요. 해지하고 나중에 다시 시작하시면 이 가격이 돼요.\n해지는 다음 화면에서 바로 하실 수 있어요.', { price })
        : t('{date}부터 새로 시작하는 분은 월 {price}원이에요. 해지하고 그 뒤에 다시 시작하시면 이 가격이 돼요.\n해지는 다음 화면에서 바로 하실 수 있어요.', {
          date: fmtDate(`${keep.from}T00:00:00`, { month: 'long', day: 'numeric' }), price,
        }),
      [{ text: '닫기', style: 'cancel' }, { text: '구독 화면 열기', onPress: () => openManageSubscription(url) }],
    );
  } finally {
    busy = false;
  }
}
