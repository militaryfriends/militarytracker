/**
 * 가진 기구 고르기 (2026-11-25 클라이언트 요청) — 온보딩 '운동 장소' 다음 한 화면과 MY › 내 정보에서 같이 쓴다.
 *  헬스장: "일반 헬스장이에요"(기본 · 누르면 바로 다음) / "없는 기구가 있어요" → 없는 기구를 끈다
 *          ('작은 헬스장이에요' 였는데, 큰 헬스장에 몇 가지만 없는 사람이 자기 이야기로 읽지 않았다 — 1/2 회원 의견)
 *          케이블 · 머신이 몇 가지만 있으면(12/25 대표) 칩 아래 "일부만 있어요"를 펼쳐 있는 것만 남긴다.
 *          스쿼트랙은 바벨 옆에 따로 묻는다(1/2 대표) — 바벨은 있어도 랙이 없는 곳이 많다.
 *          안 펼치면 칩 여섯 개뿐이다(온보딩은 단순하게, 필요한 사람만 한 번 더).
 *  홈트  : 맨몸만 · 덤벨 · 밴드 · 턱걸이바 · 벤치(또는 의자) 체크
 * 저장값은 늘 배열이다(헬스장 기본 = GYM_KIT 전부) — 프로필은 merge 로 저장돼 undefined 로는 예전 값이 안 지워진다.
 */
import { useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../Text';
import { colors, useThemeMode } from '../../theme';
import { t } from '../../i18n';
import {
  GYM_KIT, GYM_PIECES, HOME_KIT, KIT_LABEL, NO_RACK, PIECE_KINDS, PIECE_LABEL, hasRack, isPartial, isPiece, isSmallGym, piecesHeld, withPieces, withRack,
  type GymPiece, type Kit, type PieceKind,
} from '../../data/equipment';
import { Opt } from './basicSteps';
import { o } from './styles';
import { PressableScale } from '../../ui';

/** 작은 헬스장에서 묻는 것 — 스쿼트랙은 바벨 바로 옆에 */
const SMALL_KIT: Kit[] = ['bb', 'rack', 'db', 'mc', 'cb', 'sm'];

/** 이 장소에 맞는 기구 목록인가(장소를 바꾸면 예전 목록은 버린다) */
export function equipFits(env: 'gym' | 'home', equip: string[] | undefined): equip is string[] {
  if (!Array.isArray(equip)) return false;
  const pool = (env === 'gym' ? GYM_KIT : HOME_KIT) as string[];
  return equip.every((k) => pool.includes(k) || (env === 'gym' && (isPiece(k) || k === NO_RACK)));
}

export function defaultEquip(env: 'gym' | 'home'): string[] | undefined {
  return env === 'gym' ? [...GYM_KIT] : undefined;
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <PressableScale haptic="select" style={[o.chip, on && o.chipOn]} onPress={onPress}
      accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
      <Text style={[o.chipTxt, on && o.chipOnTxt]}>{label}</Text>
    </PressableScale>
  );
}

export function EquipPicker({ env, equip, onChange, onGeneralGym, open }: {
  env: 'gym' | 'home';
  equip: string[] | undefined;
  onChange: (next: string[]) => void;
  /** 헬스장 "일반 헬스장이에요"를 눌렀을 때(온보딩은 바로 다음 화면으로) */
  onGeneralGym?: () => void;
  /** 기구를 빼러 온 사람 — '다 있어요'로 두었어도 기구 칸을 펼쳐 둔다 */
  open?: boolean;
}) {
  useThemeMode();
  const fits = equipFits(env, equip);
  const list = fits ? equip : env === 'gym' ? [...GYM_KIT] : [];
  const has = new Set(list);
  const partial = env === 'gym' && PIECE_KINDS.some((k) => isPartial(k, list));
  const [small, setSmall] = useState(!!open || (fits && isSmallGym({ env, equip: list })));
  // 낱개 고르기 — 이미 일부만 골라 둔 사람은 펼친 채로 연다
  const [detail, setDetail] = useState(partial);
  /** 이 종류가 켜져 있나(다 있거나 일부 있거나) */
  const kindOn = (k: Kit) => k === 'rack' ? hasRack(list) : has.has(k) || ((k === 'cb' || k === 'mc') && isPartial(k, list));
  const toggleKind = (k: Kit) => {
    if (k === 'rack') return onChange(withRack(list, !hasRack(list)));
    if (k !== 'cb' && k !== 'mc') return toggle(k);
    onChange(withPieces(list, k, kindOn(k) ? [] : GYM_PIECES[k]));
  };
  const togglePiece = (kind: PieceKind, k: GymPiece) => {
    const held = piecesHeld(kind, list);
    onChange(withPieces(list, kind, held.includes(k) ? held.filter((x) => x !== k) : [...held, k]));
  };
  const openKinds = PIECE_KINDS.filter(kindOn);

  const toggle = (k: Kit) => {
    const next = new Set(list);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    onChange([...next]);
  };

  if (env === 'gym') {
    return (
      <View>
        <Opt label="일반 헬스장이에요" sub="스쿼트랙 · 머신 · 케이블 · 스미스까지 다 있어요" on={!small}
          onPress={() => { setSmall(false); onChange([...GYM_KIT]); onGeneralGym?.(); }} />
        <Opt label="없는 기구가 있어요" sub="작은 헬스장 · 있는 기구로만 루틴을 짜요" on={small} onPress={() => setSmall(true)} />
        {small ? (
          <>
            <Text style={[o.desc, { marginTop: 10, marginBottom: 10 }]}>있는 기구만 켜 두세요. 꺼진 기구가 필요한 운동은 루틴에 넣지 않아요.</Text>
            <View style={o.chipRow}>
              {SMALL_KIT.map((k) => <Chip key={k} label={KIT_LABEL[k]} on={kindOn(k)} onPress={() => toggleKind(k)} />)}
            </View>
            {openKinds.length ? (
              <PressableScale haptic="select" style={o.moreRow} onPress={() => setDetail((v) => !v)}
                accessibilityRole="button" accessibilityState={{ expanded: detail }}>
                <Text style={o.moreTxt}>{t('{join} 일부만 있어요', { join: openKinds.map((k) => t(KIT_LABEL[k])).join(' · ') })}</Text>
                <Ionicons name={detail ? 'chevron-up' : 'chevron-down'} size={14} color={colors.muted} />
              </PressableScale>
            ) : null}
            {detail ? openKinds.map((kind) => {
              const held = piecesHeld(kind, list);
              return (
                <View key={kind} style={o.pieceBlock}>
                  <Text style={o.pieceHead}>{KIT_LABEL[kind]}</Text>
                  <View style={o.chipRow}>
                    {GYM_PIECES[kind].map((k) => <Chip key={k} label={PIECE_LABEL[k]} on={held.includes(k)} onPress={() => togglePiece(kind, k)} />)}
                  </View>
                </View>
              );
            }) : null}
          </>
        ) : null}
      </View>
    );
  }

  const bodyOnly = fits && list.length === 0;
  return (
    <View>
      <View style={o.chipRow}>
        <Chip label="맨몸만" on={bodyOnly} onPress={() => onChange([])} />
        {HOME_KIT.map((k) => <Chip key={k} label={KIT_LABEL[k]} on={has.has(k)} onPress={() => toggle(k)} />)}
      </View>
      <Text style={[o.desc, { marginTop: 10 }]}>여러 개 고를 수 있어요. 없는 기구가 필요한 운동은 루틴에 넣지 않아요.</Text>
    </View>
  );
}
