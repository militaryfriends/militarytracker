/**
 * 관리자 · 바코드 읽기 시험(12/24).
 * 카메라 모듈(expo-camera)이 든 새 빌드가 제대로 만들어졌는지 폰에서 확인하는 화면이다.
 * 상품을 찾아 주지는 않는다 — 읽은 번호와 검증 결과만 보인다. 회원 화면(식단 기록의 바코드)은 표 준비 뒤 따로 연다.
 */
import { useCallback, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { colors, themed, useThemeMode } from '../../src/theme';
import { Screen, TopBar, Body, PrimaryBtn, useSafeBack, EmptyState } from '../../src/components/ui';
import { useAuthStore } from '../../src/stores/authStore';
import { BarcodeCamera, barcodeCameraAvailable, useBarcodePermission } from '../../src/components/scan/BarcodeCamera';
import { normGtin } from '../../src/utils/barcode';
import { t } from '../../src/i18n';

interface Hit { code: string; type: string; ok: boolean; n: number }

export default function ScanTest() {
  const goBack = useSafeBack('/tabs/admin');
  const user = useAuthStore((st) => st.user);
  useThemeMode();
  const perm = useBarcodePermission();
  const [hits, setHits] = useState<Hit[]>([]);
  const last = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  const onCode = useCallback((raw: string, type: string) => {
    const now = Date.now();
    // 카메라는 같은 바코드를 1초에 여러 번 준다 — 같은 번호는 1.5초에 한 번만 센다
    if (raw === last.current.code && now - last.current.at < 1500) return;
    last.current = { code: raw, at: now };
    const norm = normGtin(raw);
    setHits((h) => {
      const code = norm ?? raw;
      const i = h.findIndex((x) => x.code === code);
      if (i >= 0) return [{ ...h[i], n: h[i].n + 1 }, ...h.filter((_, j) => j !== i)];
      return [{ code, type, ok: !!norm, n: 1 }, ...h].slice(0, 8);
    });
  }, []);

  if (user?.role !== 'admin') {
    return (
      <Screen>
        <TopBar title="바코드 읽기 시험" onBack={goBack} />
        <Body><EmptyState text="관리자만 볼 수 있어요" /></Body>
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar title="바코드 읽기 시험" onBack={goBack} />
      <Body>
        {!barcodeCameraAvailable ? (
          <EmptyState text="이 빌드에는 카메라 모듈이 없어요. 12월 24일 뒤에 새로 만든 앱 빌드에서만 켜져요. 코드푸시만 받은 예전 빌드와 웹에서는 이 안내가 보이는 것이 맞아요." />
        ) : !perm.granted ? (
          <View style={s.ask}>
            <Text style={s.lead}>{t('카메라 모듈이 들어 있어요. 권한을 허용하면 바코드를 읽어요.')}</Text>
            {perm.canAsk ? (
              <PrimaryBtn label="카메라 허용하기" onPress={() => { void perm.ask(); }} />
            ) : (
              <PrimaryBtn label="설정에서 카메라 켜기" onPress={() => { void Linking.openSettings(); }} />
            )}
          </View>
        ) : (
          <>
            <View style={s.cam}>
              <BarcodeCamera onCode={onCode} />
              <View style={s.frame} pointerEvents="none" />
            </View>
            <Text style={s.lead}>{t('상품 바코드를 네모 안에 비추세요. 읽은 번호가 아래에 쌓여요.')}</Text>
            {hits.map((h) => (
              <View key={h.code} style={s.row}>
                <View style={{ flex: 1 }}>
                  <Text style={s.code}>{h.code}</Text>
                  <Text style={s.meta}>{h.ok ? t('검증 숫자 맞음') : t('검증 숫자가 틀려요. 다시 비춰 보세요')}{h.type ? ` · ${h.type}` : ''}</Text>
                </View>
                <Text style={s.count}>{t('{n}번', { n: h.n })}</Text>
              </View>
            ))}
          </>
        )}
      </Body>
    </Screen>
  );
}

const s = themed(() => StyleSheet.create({
  ask: { gap: 14, marginTop: 8 },
  lead: { fontSize: 14, lineHeight: 20, color: colors.mid, marginTop: 12, marginBottom: 6 },
  cam: { height: 260, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  frame: { width: '78%', height: 120, borderRadius: 12, borderWidth: 2, borderColor: 'rgba(255,255,255,0.9)' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  code: { fontSize: 17, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  meta: { fontSize: 12, color: colors.muted, marginTop: 2 },
  count: { fontSize: 13, fontWeight: '700', color: colors.mid },
}));
