/** 온보딩 단계 화면 공용 스타일 — 예전 app/onboard.tsx 의 값 그대로 */
import { StyleSheet } from 'react-native';
import { colors, themed } from '../../theme';

export const o = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  progRow: { flexDirection: 'row', gap: 5, padding: 22, paddingBottom: 0 },
  progBar: { flex: 1, height: 3, borderRadius: 3, backgroundColor: colors.panel3 },
  progOn: { backgroundColor: colors.ink },
  scroll: { flex: 1 },
  scrollInner: { padding: 22, paddingBottom: 16 },
  foot: { flexDirection: 'row', gap: 10, padding: 18 },
  backBtn: {
    flex: 0, minWidth: 90, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 10, paddingVertical: 15, alignItems: 'center',
  },
  backTxt: { color: colors.mid, fontSize: 14, fontWeight: '600' },
  nextBtn: { flex: 1, backgroundColor: colors.ink, borderRadius: 10, paddingVertical: 15, alignItems: 'center' },
  btnOff: { opacity: 0.35 },
  nextTxt: { color: colors.bg, fontSize: 15, fontWeight: '700' },

  stepNum: { fontSize: 11, fontWeight: '700', color: colors.muted, letterSpacing: 2, marginBottom: 10 },
  q: { fontSize: 23, fontWeight: '700', color: colors.ink, lineHeight: 32, marginBottom: 6 },
  desc: { fontSize: 13, color: colors.muted, marginBottom: 20, lineHeight: 20 },
  label: { fontSize: 12, color: colors.muted, marginTop: 16, marginBottom: 6 },
  input: {
    backgroundColor: colors.panel2, borderWidth: 1, borderColor: colors.line2,
    borderRadius: 10, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, color: colors.ink,
    // 웹: <input> 은 글자 크기만큼 기본 폭이 있어서 줄(row) 안 flex:1 이어도 화면 밖으로 밀어낸다 → 단위가 잘리고 화면이 옆으로 밀림
    minWidth: 0,
  },
  inputErr: { borderColor: colors.wrongLine },
  err: { fontSize: 12, color: colors.wrong, marginTop: 6, lineHeight: 17 },
  warn: { fontSize: 12, color: colors.ink, fontWeight: '600', marginTop: 6, lineHeight: 17 },
  grid2: { flexDirection: 'row', gap: 9 },
  opt: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.line2,
    borderRadius: 10, padding: 15, marginBottom: 9, flex: 1,
  },
  /** 채팅 온보딩 — 한 화면에 다 보이게 조금 촘촘히(12/17) */
  optChat: { paddingVertical: 11, paddingHorizontal: 13, marginBottom: 7 },
  /** 장소 아래 'PT도 받고 있어요' — 하나만 고르는 칸(Opt)과 달리 더하는 체크 칸(1/1) */
  ptRow: { flexDirection: 'row', alignItems: 'center', gap: 10, justifyContent: 'flex-start', borderRadius: 10, minHeight: 46, paddingHorizontal: 13, marginTop: 4 },
  optOn: { borderColor: colors.ink, backgroundColor: colors.panel2 },
  optTxt: { fontSize: 15, color: colors.mid },
  optTxtOn: { color: colors.ink, fontWeight: '600' },
  optSub: { fontSize: 11.5, color: colors.muted, marginTop: 2 },
  optDot: { fontSize: 14, color: colors.muted },
  optDotOn: { color: colors.ink },
  chipRow: { flexDirection: 'row', gap: 7, flexWrap: 'wrap', marginBottom: 4 },
  chip: { borderWidth: 1, borderColor: colors.line2, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 14, minHeight: 40, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  chipTxt: { fontSize: 13, color: colors.mid },
  chipOnTxt: { color: colors.bg, fontWeight: '600' },
  /** 작은 헬스장 — 케이블 · 머신 낱개 고르기(12/25). 조용한 한 줄로 열고, 연 뒤에도 칩 다섯 개보다 한 단계 아래로 보이게 */
  moreRow: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 44, marginTop: 6 },
  moreTxt: { fontSize: 13, color: colors.mid, fontWeight: '600' },
  pieceBlock: { marginTop: 6 },
  pieceHead: { fontSize: 11.5, color: colors.muted, marginBottom: 7 },
  /** 이미 아는 답 한 줄(12/26) — 앞 화면에서 고른 성별. 묻는 칸이 아니라 확인하는 줄이라 테두리 없이 */
  known: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  knownLabel: { fontSize: 12, color: colors.muted },
  knownVal: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.ink },
  knownBtn: { minHeight: 44, justifyContent: 'center' },
  labelTight: { marginTop: 4 },
  textBtn: { alignItems: 'center', paddingVertical: 12, minHeight: 44, justifyContent: 'center' },
  textBtnTxt: { fontSize: 13.5, color: colors.mid, fontWeight: '600', textDecorationLine: 'underline' },
}));
