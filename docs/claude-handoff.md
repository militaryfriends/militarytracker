# 인계 — 2026-12-04 기준 (main)

> 아래 "11/27 저녁 기준" 문서는 `claude/visual-fix` 때의 기록이다(그 브랜치는 11/29 에 main 으로 합쳐졌다). 검증 루틴(4절) · 파일 지도(7절)는 그대로 쓴다.

## 0. 지금 상태 (12/4)

| 어디 | 상태 |
|---|---|
| `main` | 12/4 밤 — 12/3 대표 커밋 + 12/4 재검토 수정(0-1) + 내 몸 맞추기 막대 · 사진(0-1b) + 추천 규칙 · 생체 인증 · 앱용 사진 맞추기(0-1c) |
| 서버 함수 | **12/4 23:45 배포**(65b2002). Firestore 규칙은 12/2 그대로 |
| 웹(hosting) | **12/4 23:50 배포**(65b2002) — `/embed/photo-fit`(앱 웹뷰용) 포함 |
| 앱 빌드 | **1.1.0 (iOS 빌드 3 · Android 새 빌드), nativeRev 3** — 12/4 밤 Expo 에서 main 으로 빌드, TestFlight · Play 내부 테스트로 자동 제출 |
| 스토어 | iOS 1.1.0(빌드 2)이 **심사 통과 · 출시 대기** 상태였다. 새 빌드로 바꾸려면 그 승인을 취소하고 다시 심사 — 진행 여부는 0-1c 끝 |
| 앱(OTA) | 옛 1.1.0 빌드(nativeRev 2) 사용자는 `eas update` 를 받아야 숫자가 서버와 같아진다. 새 모듈 기능은 옛 빌드에서 숨는다 |

### 0-1. 12/4 재검토에서 고친 것 (`claude/review-1204` — main 에 들어감)

- **오프라인에서 프로젝트가 기기에서 지워질 수 있던 것** — `bodyService` 의 세 조회를 `getDocsFromServer` 로(오프라인 `getDocs` 는 실패가 아니라 빈 결과를 준다). 12/1 에 "앱을 켤 때마다 서버와 대조"를 넣으면서 노출이 커졌다.
- **허리로 잰 몸의 근육 상한이 한 번에 걸리던 것**(12/2 검수 7 수정의 부작용) — 체지방 F4 중심에서 갑자기 걸려 허리 1~2cm 에 체지방이 몇 %p 튀었다(남 175/95kg: 허리 82 → 21%, 84 → 29.5%). F4 → F5 사이에서 서서히 걸리게.
- 며칠 전 계산값으로 프로젝트를 시작할 때 옛 입력 체중이 그 뒤의 체중 기록을 밀어내던 것(`recordProfileWeight` 에 계산 시각).
- 코치 체중 추세도 '체중을 새로 넣은 기록'부터(앱 `trendWeight` 와 같게) — 고쳐 넣은 체중을 "너무 빠르게 느는 중"으로 읽지 않게.
- `engine.native.ts` 타입 오류 3건(a0d0f01 에서 생김 — `npx tsc --noEmit` 이 실패하고 있었다).
- 검증: npm test 74/74 · check:overnight:real 0건 · tsc · functions build · coach route 170/170 · signals 통과.

### 0-1b. 내 몸 맞추기: 막대 + 사진(`claude/body-fit` · `claude/improve-1204` — main 에 들어감)

- **칸 대신 막대**(`src/ui/Slider.tsx`) — 눈금은 예전 칸 값 그대로, 사이를 0.05 단위로. 남녀 축 끝값을 검수 시트로 확인하고 고도 체지방에서 배 끝이 뾰족해지던 것을 줄였다(`morphFor`).
- **사진으로 내 몸 맞추기 — 웹에서 모두에게**(`app/project/photo-fit.tsx`, 내 몸 맞추기 화면 위쪽 카드로 들어간다. 처음엔 관리자만이었고 12/4 밤에 열었다 — 스토어 출시 전이라 먼저 써 보며 다듬기로. 화면에 '시험 중' 표시. 앱에는 아직 안 보인다 — 사진 모듈이 든 빌드가 필요).
  - 길: 사진 고르기 → 자세 점으로 사람 범위 · 발끝(MediaPipe Pose) → 사람 분리 두 번(전체 → 사람만 잘라 다시) → 높이별 폭 · 두께 → 3D 몸을 맞춤(카메라 각도 · 거리 · 다리 비율까지 같이 푼다) → 겹쳐 확인(흰 선 = 사진, 빨간 선 = 저장될 3D 몸) → 저장.
  - 바꾸는 것은 `profile.bodyShape` 의 배 · 하체 · 골반뿐(어깨 · 근육 분포는 막대로). **숫자는 안 바꾼다.** 허리는 "약 N cm" 로 보여 주고 버튼을 누르면 '내 몸 다시 계산'의 허리 칸에 채워 연다 — 거기서 넘어가야 엔진이 다시 계산한다.
  - 사진은 브라우저 밖으로 안 나가고 저장도 안 한다. 서버 호출 · AI 호출 없음(동의 화면 대상 아님). 내려받는 건 MediaPipe 실행 코드(jsDelivr, 1.3.0 고정)와 모델 둘(Google 저장소).
  - 검증은 **합성뿐**이다 — 숫자 · 읽는 법 · 남은 일은 `scripts/body-fit-eval/README.md`. 요약: 몸에 붙는 옷이면 허리 1cm 안팎. 헐렁한 반바지는 처음엔 +9cm 였고, 옷이 덮은 줄을 덜 믿게 한 뒤(12/4 밤) 1.7cm — 대신 옷이 덮은 곳의 축은 막대로 맞추게 안내한다. 온몸이 옷이면 그대로 읽는다.
  - 스토어에 내기 전에: ① 실제 사람 사진 묶음으로 허리 오차 재기 ② 온몸을 덮은 옷(긴팔 · 긴바지) 다루기 ③ MediaPipe 파일을 우리 호스팅으로 옮기기(지금은 밖에서 받는다) ④ 앱에서 쓰려면 카메라 · 사진 모듈과 기기 안 분리 모델이 필요(새 빌드) ⑤ 웹에서 바로 찍게 하려면 `firebase.json` 의 `Permissions-Policy: camera=()` 를 풀어야 한다(지금은 파일 고르기만) ⑥ 풀이가 화면을 1.5~3초 붙잡는다 — 워커로 옮기기.
- 검증: npm test 83/83 · tsc · check:theme · 웹 내보내기 · 헤드리스 크로미움에서 화면 끝까지(남 · 여 · 뒤바뀐 사진 · 허리 다시 계산 이동).

### 0-1c. 12/4 밤: 추천 규칙 · 생체 인증 · 앱용 사진 맞추기 (`claude/v110` — main 에 들어감)

- **추천 카드**: F3(남 17% · 여 27%)인데 감량 하한(BMI 20)까지 5kg 이 안 남은 몸은 '근육 유지 감량' 대신 린매스업 추천(`lowCutRoom`). 감량 카드는 그대로 고를 수 있다. 12/2 검수의 여 160cm 55.8kg 이 이제 린매스업.
- **생체 로그인 · 앱 잠금 · 계정 삭제 전 확인** — CLAUDE.md "생체 인증 · 앱 안 웹뷰". 함수 서비스 계정에 토큰 생성자 역할을 콘솔에서 줬다(자기 자신에게만).
- **앱에서 사진으로 내 몸 맞추기** — 웹뷰. iOS 는 사진 고르기 창에 '사진 찍기'가 같이 떠서 카메라 사용 문구를 넣었다. Android 는 갤러리에서 고르기만(카메라 권한을 선언하지 않았다).
- 검증: npm test 86/86 · check:overnight:real 0건 · tsc · functions build · coach 3종 · 웹 · iOS · Android 번들 내보내기 · `/embed` 화면을 헤드리스 브라우저에서 끝까지(메시지 3종 확인).
- **실기기에서만 확인되는 것(아직 안 함)**: Face ID · 지문 창, 보관함 읽기 · 얼굴 재등록 뒤 무효 처리, 앱 잠금의 나갔다 오기, 웹뷰의 사진 고르기 창(iOS 카메라 · Android 갤러리), 웹뷰에서 모델 40MB 내려받기.
- AI 코치 실제 모델 점검(12/4, Haiku 4.5, 170문항): 오류 0 · 코드 검사 137/154(89%, 11/11 기준 91%). 걸린 것은 대부분 검사기가 "피하라"고 말한 음식 · 종목을 잡은 것. 실제 흠 2건 — 집에서 하는 회원에게 랫풀다운 언급(c084), 줄임말 '사레레'를 정식 이름으로 안 받음(n10). **Sonnet 채점은 0건** — 채점 모델 id(`claude-sonnet-4-5`)가 더는 안 불려서 조용히 건너뛴다(스크립트의 JUDGE 를 바꿔야 한다). AI 식단은 여전히 앱에서 직접 봐야 한다.
- 안 한 것: 홈 카드 배치 · "내 몸과 가장 비슷한 건?" 고르기 · 인트로(화면만 바뀌는 일이라 코드 푸시로 나중에), 테스트 계정 정리(나중에), 영상 도메인(미정).

### 0-2. 아직 남은 것

결정이 필요한 것
- 근육 많은 몸의 증량 카드 — 12/1 에 "변화가 작다고 정직하게 말하기"로 넣었다. 대표가 다른 방향을 정하면 `gainNote` · `BULK_MIN_DIM` 만 바꾸면 된다.
- 마른 체형의 지금 몸 ↔ 예상 몸 차이가 약함(검수 8) — 숫자로는 근육 한 칸이 늘어난다. 아바타 표현 문제라 화면을 보고 판단.
- 홈 카드 배치 · "내 몸과 가장 비슷한 건?" 고르기 · 인트로 — 보류 중.

확인을 못 한 것
- AI 식단 프롬프트(알레르기 · 편의점 · 단백질 양)와 코치 '오늘 할 데이'는 실제 모델로 돌려 보지 않았다 — 키가 있는 맥에서 `node scripts/coach-eval/run-live.cjs --tag 1202 --judge`, AI 식단은 유제품 제외 · 편의점 계정으로 직접.
- 새로고침 뒤 옛 프로젝트로 돌아가는 문제(6번 중 1번)의 원인은 확정 못 했다. 막은 경로 둘(앱 켤 때 서버 대조 · 다른 창 저장본 따라 읽기)이 맞는지는 재현이 안 돼 확인 못 함.
- 알림(운동 시간 · 결석 · 구독)은 폰에서만 확인된다. 결제 · 구독 흐름은 검수 범위 밖이었다.

출시 전 정리
- 영상 주소가 아직 r2.dev(개발용 · 속도 제한) — 커스텀 도메인으로(`media/README.md` "R2 버킷" 6).
- 테스트 계정(ADMIN)에 검수 값이 남아 있다: 11/30 체중 98kg 기록, AI 동의 켜짐, 12/1 프로젝트.
- 디클라인 벤치 수정본 1개(따로 전달 예정), 우드찹 영상 없음(활성 종목 178개 중 1개).
- M4 맥 `media/` 에 옮기기용 임시 파일(.bundle · .tgz 15개, 약 40MB) — git 에는 안 들어간다. 지워도 된다.

---

# (기록) 인계 — `claude/visual-fix` 브랜치 (2026-11-27 저녁 기준)

노트북 Claude Code(Remote Control)가 이 문서 하나로 이어받을 수 있게 쓴다. 규칙은 루트 `CLAUDE.md` 맨 위 "Claude 작업 규칙"이 우선이다.

## 1. 지금 상태 한눈에

| 어디 | 상태 |
|---|---|
| 브랜치 `claude/visual-fix` | 아래 2절 전부 들어 있음. **main 에는 아직 병합 안 함** |
| 웹 미리보기 | https://military-tracker-96bdd--visual-ovw2ri5l.web.app (채널 `visual`, 12/10 만료) — 브랜치 최신(패치 09)까지 반영 |
| 운영 Firestore 규칙 | 11/27 00:18 대표 승인 후 콘솔에서 게시 — 이 브랜치의 `firestore.rules` 와 같다(`projects.size() <= 4` 포함) |
| 운영 서버 함수(Functions) | **옛 엔진 그대로**. 이 브랜치의 엔진 변경은 함수 배포 전까지 '실제로 시작되는 프로젝트'에 안 들어간다 |
| 앱(OTA · 스토어) | 옛 버전. production 채널 마지막 업데이트 d9fbd88 |

미리보기도 **운영 Firestore · Functions 를 쓴다** — 미리보기에서 '프로젝트 시작'을 누르면 진짜 데이터가 생기고, 서버는 옛 엔진으로 계산한다(그래서 카드는 6개월인데 시작된 프로젝트는 3개월).

## 2. 브랜치에 들어간 것 (main 대비)

화면
- 포인트 색 빨강 → 라벤더(`src/theme/palette.json` 의 `red*` 토큰 값만 바꿈 — 이름은 그대로). 탭 아이콘 직접 그린 SVG(`src/components/TabIcons.tsx`). "DAY" → "일차". 온보딩 "STEP n / 13" → "n / 13", "MY ›" → "내 몸 ›".
- 남녀 아바타 교체(남 확정 자세, 여 r59) — `assets/avatar/*`.
- 카드 설명 넘침 수정(`ProjectCard` how 2줄 · reason 3줄), "첫 달 ±Xkg" 줄.
- **다음 몸**(`src/components/body/NextBody.tsx`): 진행 중 프로젝트가 끝난 몸에서 다시 계산한 다음 카드. 끝 몸 칸이 지금과 같으면 칸이 바뀌는 카드를 먼저.
- **내 목표로 정하기**(`src/components/body/TargetPanel.tsx`): 몸무게로 / 기간으로(3 · 6 · 9 · 12개월). 고른 뒤 값을 바꾸면 선택도 따라간다.
- 허리-체중 모순 안내(`waistMismatch`, 막지 않음). 15세 이상(앱 · 서버 함수 `sanitizeInput`).
- 성별이 바뀌면 맞춘 체형(`profile.bodyShape`) 초기화. 내 몸 맞추기를 새로 열 때 저장값 대신 '보통'이 보이던 문제 수정(`app/project/fit.tsx`).
- 결과 화면 '근육' → '근육량'(적은 편 · 보통 · 많은 편 · 많음 · 아주 많음).

엔진(`src/utils/*` = `functions/src/engine/*` 두 벌)
- 감량 카드 = 감량 n개월 + 고정 3개월(체중 고정), 증량 카드 최소 6개월. `planTarget` 도 최소 6개월(짧은 감량은 고정을 늘림, `keepFor`).
- 날짜만 정한 감량은 최대 감량 카드 목표(F2 가운데)에서 멈춤. 날짜가 넉넉하면 근육 유지 감량으로.
- 감량 중 제지방 손실(Forbes 몫 × `LEAN_LOSS_SHARE` 0.5). 여성 근육 칸 +0.9(키 기준 1.65m).
- 칼로리 바닥(기초대사량 · 남 1,500 · 여 1,200)에 걸리면 실제로 낼 수 있는 속도로 그린다(`achievableCutRate`). 최대 감량이 근육 유지 감량과 같아지면 흐림, 뺄 여유가 없으면 린매스업 추천.
- 벌크업 잉여 하한 250(린매스업 150과 같은 칼로리로 보이던 문제). 단백질 기준 체중 = min(체중, BMI 27 체중). 홈 맨몸 빈 날 채움. 체지방 하한 클램프.

점검
- `scripts/overnight-check.ts` — 몸 23,328조합 × 카드 · 내 목표 · 다음 몸 · 루틴 540개를 규칙으로 검사. `npm run check:overnight` / `npm run check:overnight:real`(BMI 18.5 이상만).
- 현재 결과(11/29): 현실 범위 19,440조합 중 **0건**. 남았던 15건(15세 · 145~152cm · BMI 25 여성이 근육 M5)은 키 · 체중만일 때 근육 칸을 M4 안에서 멈추게 해 고쳤다(`bodyComp.ts estimateBodyComp`). 1건이라도 나오면 회귀다.

## 3. 다음 할 일 (대표 결정이 필요한 순서)

1. **서버 함수 배포 + OTA 를 같은 날** — 함수만 먼저 바꾸면 옛 앱 사용자는 카드엔 3개월이 보이는데 6개월이 시작되는 반대 문제가 생긴다.
   순서: (규칙은 이미 됨) → `npm run deploy:functions` → OTA preview 채널에서 확인 → production. **전부 대표 OK 후.**
2. main 병합 — PR 을 만들어 선웅이형이 본다(엔진 · 규칙 · functions 가 바뀌었으니 리뷰 필수).
3. 선웅이형 전달: main `firestore.rules` 도 `<= 4`(병합하면 해결), 엔진 보정 3가지(제지방 손실 · 여성 칸 · 칼로리 바닥).
4. 남은 일: 여자 아바타 모델 자체(허리-골반 비율 · 자세 · 조명 — 블렌더 작업), 첫 방문 3D 지연(정지 이미지), 홈 카드 배치, 프로 잠금 UI.

## 4. 검증 루틴 (엔진이나 카드 화면을 건드렸으면 매번)

```bash
npm run engine:sync           # src/utils → functions/src/engine 복사
npm test                      # 동기 확인 + 예시 A~E + 단위 테스트
npm run check:overnight:real  # 전수 점검(현실 범위) — 0건이 기준
npx tsc --noEmit              # 앱 타입
npm --prefix functions run build   # 서버 함수 타입
```

## 5. 미리보기 배포

- 브랜치에 push → GitHub Actions "웹 미리보기 배포" 를 branch `claude/visual-fix`, channel `visual` 로 실행.
  `gh` 가 있으면 `gh workflow run preview.yml --ref claude/visual-fix -f channel=visual`.
- 페이지가 브라우저에 **1시간 캐시**된다. 확인할 땐 주소 뒤에 `?v=숫자`.
- 워크플로의 `patches/*.b64` 적용 단계는 클라우드(git push 불가) 우회용이었다. 노트북에서는 그냥 push 하면 된다(단계는 남겨둬도 무해).

## 6. 주의

- Windows 에서 `firebase deploy --only functions` 의 predeploy(`npm --prefix "$RESOURCE_DIR" run build`)가 CMD/PowerShell 에서 `$RESOURCE_DIR` 를 못 풀어 실패할 수 있다 → Git Bash 에서 실행하거나, `npm --prefix functions run build` 를 먼저 돌린 뒤 배포.
- 비밀번호 · 키 · 토큰은 Claude 가 입력하지 않는다. 로그인(gh · firebase · eas)은 대표가 직접. 서비스 계정 키 내용은 출력하지 않는다.
- 대표 계정 프로필은 테스트용(여 · 176cm · 68kg · 허리 70). 남자 때 맞춘 체형 값이 남아 있으면 '내 몸 맞추기 › 전부 보통으로 › 저장'.
- 진행 중 테스트 프로젝트(근육 유지 감량 3개월)는 옛 서버 엔진으로 시작된 것.

## 7. 파일 지도

- 엔진: `src/utils/{bodyComp,projection,bodyAnalysis,planner,body}.ts` → `functions/src/engine/*`(복사본)
- 서버 프로젝트 시작: `functions/src/index.ts`(bodyProjectStart · planTarget 호출) · `functions/src/bodyProject.ts`(sanitizeInput)
- 카드 · 결과 화면: `app/project/{index,compare,analysis,fit,start}.tsx`
- 몸 컴포넌트: `src/components/body/{ProjectCard,TargetPanel,NextBody,MyBodyCard,AvatarView,format}.tsx`, 3D 모프 `avatar3d/morph.ts`
- 온보딩: `src/components/onboard/*`
- 기록(claude.ai 프로젝트 문서): 63 브랜치 작업기록, 64 전수 점검 보고(11/27 저녁 추가분 포함)
