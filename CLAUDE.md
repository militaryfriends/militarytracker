# MilitaryTracker — 작업 메모

## Claude 작업 규칙 (대표 지시 · 2026-11-27) — 아래 내용보다 우선

**먼저 읽을 것: `docs/claude-handoff.md`** (지금 브랜치 상태 · 다음 할 일 · 검증 루틴).

대표와 일하는 법
- 대표는 김민규(규케터) — 비전공자. 보고는 **반말 · 짧게 · 결론 먼저**, 기술 용어는 비유로 푼다. 질문엔 판단 기준부터 말하고 답한다. 좋은 척하지 말고 문제는 먼저 말한다.
- 시키면 바로 한다. 되돌리기 어렵거나 실사용자에게 나가는 것만 먼저 묻는다.

절대 규칙
- **운영 반영은 대표 OK 후에만**: `firebase deploy`(함수 · 규칙 · 본 사이트 hosting), `eas update` production · `eas build` · `eas submit`, `git push … main`. (`.claude/settings.json` 이 이 명령들은 항상 묻게 해 둠.) 미리보기 채널 · `claude/*` 브랜치 push 는 괜찮다.
- 브랜드 = "데이터 기반 정직함" — 확인할 수 없는 숫자 · 과장 · 인과 주장 금지. 화면 글자는 한국어가 원본 — 영어는 사전으로 바꿔 보인다(12/5 다국어, 아래 '다국어' 절). '분석 · 스캔' 금지 → '계산'(앱은 몸을 스캔하지 않는다). 영어도 analyze · scan · diagnose · guarantee 금지.
- 엔진은 두 벌(`src/utils` = `functions/src/engine`) — 고치면 `npm run engine:sync`. 서버는 입력으로 다시 계산하므로 엔진 변경은 **함수 배포 + OTA 를 같은 날** 내야 화면과 실제 프로젝트가 맞는다.
- 엔진 · 카드 화면을 건드리면 검증 루틴(`docs/claude-handoff.md` 4절)을 돌리고 결과 숫자를 보고에 적는다. `npm run check:overnight:real` 은 0건이 기준(11/29) — 1건이라도 나오면 회귀다.
- 비밀번호 · 키 · 토큰은 입력하지 않는다(로그인은 대표가). 서비스 계정 키 · `.secret.local` 내용은 출력하지 않는다.
- 작업 단위마다 커밋하고 `claude/*` 브랜치에 push 해 둔다(작업 환경이 날아간 적이 있다).

색 메모: 11/26 라벤더로 바꿨다가 **11/28 대표 결정으로 빨강(#D13848)으로 되돌렸다**(49a6960). 탭은 기본 아이콘(Ionicons) + 켜진 탭 빨간 판 · 빨간 아이콘 · 글자.
고른 날(운동 탭) · 지금 할 세트(세션) · 진행 막대는 11/25 검수 반영대로 흰색(ink) + 테두리. 규칙(한 화면에 포인트 하나)은 같다.


Expo SDK 58 · React Native 0.88 · expo-router · TypeScript(strict) · Zustand · Firebase

## 검증

```bash
npx tsc --noEmit                  # 앱
npm run check:theme               # 두 모드 색 대비 (palette.json 을 바꾸면)
cd functions && npm run build     # Cloud Functions
npm test                          # 엔진(체형 예측) 예시 A~E + 서버 복사본 동기 확인
npx expo export --platform web    # 번들 스모크 테스트
npm run deploy:rules              # firestore + storage 규칙, 인덱스
npm run deploy:functions
npm run deploy:hosting            # 웹 export + hosting
```

## 세션을 시작하면 — 연결된 맥의 저장소 먼저 최신으로 (사용자가 정한 기본값, 2026-11-29)

맥(M4 `/Users/sunwoongshin/Dev` · M1 `/Users/edwardshin/Dev`)이 연결된 세션이면, 어느 맥이든 **첫 작업 전에 묻지 않고 pull 한다**
(질문 · 조회만 하는 세션도). 사용자가 다른 맥에서 커밋 · 푸시한 것을 놓치지 않게 하려는 것이다. smiscamp 저장소와 같은 규칙.

1. 그 폴더의 삭제 권한을 받아 둔다(pull 이 `.git` 잠금 파일을 지운다 — 없으면 `.lock` 이 남아 맥의 git 이 멈춘다).
2. 저장소 루트에서 배포 키로 받아 온다:

```bash
export GIT_SSH_COMMAND="ssh -i $PWD/.git/claude_deploy_key -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile=$PWD/.git/known_hosts_claude"
git fetch git@github.com:militaryfriends/militarytracker.git main
git log --oneline main..FETCH_HEAD          # 받을 커밋 — 없으면 끝
```

3. 받을 커밋이 있으면 **fast-forward 만** — 커밋 안 된 변경(사용자 · 다른 세션 작업)은 autostash 로 지킨다:

```bash
git merge --ff-only --autostash FETCH_HEAD && git update-ref refs/remotes/origin/main main
```

   - fast-forward 가 안 되면(이 맥에 안 올린 커밋이 있음) 멈추고 사용자에게 알린다 — 마음대로 rebase · reset 하지 않는다.
4. 작업이 끝나면 커밋 · 푸시까지 한다(다른 맥이 받을 수 있게): `git push git@github.com:militaryfriends/militarytracker.git main`.
   `node_modules` 를 바꾸는 변경(package.json)이 들어왔으면 그 맥 터미널에서 `npm install` 하라고 알린다.

## UI 규칙 (다크 · 라이트 · 모션)

- **색은 `src/theme` 의 `colors.*` 로만, 렌더 중에 읽는다.** 값은 `src/theme/palette.json` 한 곳(두 모드).
  파일 맨 위에서 값으로 저장하지 않는다(`const X = colors.ink` → 그 순간 모드에 묶임). 새 색이 필요하면 palette.json 에
  두 모드 모두 넣고 `npm run check:theme`.
- **스타일은 `const s = themed(() => StyleSheet.create({ … }))`.** 모드마다 한 번 만든다.
- **색을 읽는 컴포넌트는 맨 위에서 `useThemeMode()`** 를 한 번 부른다(모드가 바뀌면 그 자리에서 다시 그려진다 — 화면을
  새로 띄우지 않는다). `renderItem` 안에서 색을 읽는 FlatList · SectionList 는 `extraData` 에 모드를 넣는다.
- **B3 디자인(2026-11-15, 시안 '내 몸 중심')**: 모노 + **레드 포인트** — 지금 상태는 위 '색 메모'(큰 주 버튼 · 켜진 탭은 빨강, 고른 날 · 지금 할 세트 · 진행 막대는 흰색). 노랑 · 초록 강조는 쓰지 않는다. 처음 규칙: 빨강(`red` · `onRed` · `redText` · `redSoft` · `redLine`)은
  **지금 할 한 가지**에만 쓴다: 주 버튼(`PrimaryBtn` · 시작), 지금 있는 탭, 지금 할 세트, 고른 날, 진행 막대의 채움. 끝낸 것은 흰 체크(`ink`), 경고는 선 + 글자.
  한 화면에 빨강 덩어리가 둘이 되지 않게 한다(세션의 '다음'은 그 종목 세트를 다 끝냈을 때만 빨강).
  모양: 알약 버튼(반지름 = 높이의 절반), 카드 모서리 20~28, 아래에서 올라온 시트(`panel` + 위 모서리 28), 큰 숫자는 `FONT.num`.
  `accent`(= `ink`) · `onAccent` 는 옛 모노 토큰 — 고른 칩 · 끝낸 표시처럼 '빨강이 아닌 강조'에만 남아 있다.
- **탭은 떠 있는 알약**(`src/components/TabBar.tsx`, 오늘 `home` · 운동 `plan` · 코치 `coach` · 식단 `diet` · 내 몸 `my`). 화면 위에 떠 있어 내용이 밑으로 지나간다 →
  탭 화면의 스크롤 끝에는 여백(`paddingBottom: 132`, `Body tab`, 아래 고정 버튼은 `useTabSpace()` 위)을 둔다. 운동 중 · 키보드가 떴을 때는 숨는다.
  관리자 계정에게만 여섯째 탭 '관리자'(`admin`)가 붙는다(11/29). '종목과 자세'(`/tabs/form`)는 탭에 없고 운동 탭의 한 갈래(`WorkoutSwitch`) — 탭 바에서는 '운동'이 켜진다. 옛 주소 `/coach` 는 `/tabs/coach` 로 보낸다.
- 홈(오늘) 맨 위는 내 몸(`body/HomeHero.tsx` — 지금 몸 + 목표 몸까지 %) + '오늘 할 일' 시트. 숫자는 MY(내 몸) 카드와 같은 계산(`useNowBody` · `progressPct`).
- **사진 · 영상 위 글자와 막은 모드와 상관없다** — `onMedia` · `onMediaSub` · `mediaDim` · `mediaBadge` 토큰을 쓴다(`ink` 금지).
- **처음 설치하면 기기 설정과 상관없이 블랙(다크)으로 시작한다(12/23 대표)** — 규칙은 `src/theme/pref.ts` 한 곳, 웹 첫 바탕(`app/+html.tsx`)도 같은 규칙. '시스템'은 설정에서 직접 골랐을 때만.
- **줄임말은 '밀터프'**(12/23 대표 — '밀프'는 오해 소지). 화면 글자 · 코치 문구 · 번역 사전에 '밀프'를 쓰지 않는다(종목 별명 '밀프 = 밀리터리프레스'만 예외, 시험 `owner1223.test.ts`). 온보딩 진행 고리 가운데는 글자 대신 로고(`assets/brand/m-mark.png`).
- **누를 때 진동은 기본 끔**(12/23 대표) — 설정에서 켠 사람만(`src/ui/hapticsPref.ts`). 휴식 끝 알림 진동은 그대로.
- **요금제 · 가격(2027-01-03 대표)**: 요금제는 **PREMIUM 하나, 월 9,900원 고정 + 연 59,900원**. 가격이 오른다는 말(출시가 · 4월 1일 · 12,900원)은 모두 뺐고 다시 넣지 않는다(시험 `owner1223.test.ts`). 판 적 없는 가격에 줄을 긋지 않는다(공정위 고시 20일 기준 · 애플 2.3.1). 약관 제4조의 '출시 가격으로 시작한 회원은 이어 쓰는 동안 올리지 않는다'는 그대로 지킨다.
- **맥스는 더 팔지 않는다(1/3)**: `entitlements.ts` `MAX_ON_SALE = false` · `MAX_FEATURES = []`. 맥스에만 있던 것(사진 기록 하루 10장 · 코치 하루 30회)은 PREMIUM 에 들어 있다. 화면의 '맥스로 올리기' 코드는 스위치 뒤에 남아 있다(쓰던 사람의 갱신 · 환불을 읽어야 해서 판정 `isMaxSub` · 상품 id 는 그대로). **스토어의 맥스 상품을 내리지 말 것** — 애플은 쓰던 사람의 갱신까지 멈춘다.
- 모드 전환은 `toggleTheme()`(홈 토글) · `chooseTheme()`(MY › 화면). 옛 바탕 막이 240ms 동안 걷힌다(ThemeProvider).
  앱 전체를 한 번에 다시 그리므로, 언젠가 토글이 굼떠지면 smiscamp `ThemeLane` 처럼 안 보이는 화면을 뒤로 미룬다.
- 상태 표시줄은 ThemeProvider 가 맡는다. 루트 레이아웃에서 모드를 구독하는 것을 늘리지 않는다.
- **로그인 · 회원가입은 테마와 상관없이 항상 다크** — `colors` 대신 `src/components/auth/palette.ts` 의 `D`(다크 팔레트 고정),
  화면에서 `<StatusBar style="light" />`. 로고 모션은 `src/components/brand/`(BrandMark · intro.ts 시간표 · geometry.ts 고리 위치).
  바탕은 단색 `D.bg` — 노이즈 · 그레인을 깔지 않는다(먼지처럼 보여 뺐다).
- 로고 이미지 · 앱 아이콘 · 스플래시 · 파비콘은 `python3 scripts/brand-assets.py` 가 원본 2개(`media/brand/`)에서 만든다.
  직접 그리지 말 것. 로고를 바꾸면 스크립트를 다시 돌리고, 출력된 고리 위치를 `geometry.ts` 에 맞춘다. 아이콘 · 스플래시는 새 빌드부터 바뀐다.
- **첫 실행 인트로 v2(12/15, `app/intro.tsx`)**: 이 기기에서 처음 켠 로그아웃 상태면 언어 고르기 다음 · 가입 앞에 한 번(기기 저장 `mt-intro-v1`, `src/stores/introStore.ts`, 라우팅 가드).
  **12/24 영상 · 소리 = v7 B(대표 "b로 ㄱㄱ")**: 별이 모여 숫자(새해판 2026) → 별이 뭉친 공이 쳐서 2027 → 부서져 쏟아지고 → 공이 머리가 되어 두 사람이 선다(3.9초, 코드로 그린 영상 `assets/intro/*.mp4` — 만드는 코드는 mtr `jobs/app_intro_v2/v7`, 끝 사진은 그대로) → '회원님, 몸 만드실 준비 되셨나요?' → '성별을 골라 주세요' → 고르면 '환영합니다.' → 기능 슬라이드(`app/welcome.tsx`, 12/16) → 가입 화면.
  글자 · 시각 · 소리 · 진동 · 새해판 날짜는 `src/components/intro/timeline.ts` 한 곳. 고른 성별은 온보딩이 이어받아 나이부터(`takeIntroSex`). '이미 계정이 있어요' → 로그인.
  **새해판**: 폰 날짜 2026-12-16 ~ 2027-01-07 이면 2026 → 2027 숫자와 문구가 바뀐다(`introVersion`, 12/16 대표 '지금부터 바로') — '새해 복 많이 받으세요'는 1/1 부터, 그 전엔 '환영합니다.'(`introHello`). 지나면 저절로 기본판, 심사 메모에 한 줄 적는다.
  건너뛰기 · 앱을 나갔다 옴 = 마지막 장면, 동작 줄이기 · 영상 실패 = 사진. 소리는 두 파일(`beats_ny|base` 앞부분 0초부터 · `step` 착지 1.73초부터), `expo-audio`(무음 스위치를 따름, 새 빌드부터) — 없는 빌드에서는 소리 없이 돈다(`src/components/intro/sound.ts`).
- **스플래시 → 첫 화면은 한 장면으로 잇는다** (`src/components/brand/splash.ts`). 스플래시는 테마와 상관없이 검정 + 흰 로고 한 벌,
  로고 자리 · 크기는 `geometry.ts` 의 `SPLASH_FRAME`(= app.json `imageWidth`, 안드로이드 192dp 원 안). 스플래시를 걷는 쪽은 다음 화면이다 —
  로그아웃이면 로그인 화면이 같은 장면을 그린 뒤 걷고 `HANDOFF` 시간표로 인트로를 잇는다, 로그인 상태면 루트의 `BootCurtain` 이
  걷고 로고가 커지며 사라져 홈이 드러난다. **루트에서 `hideAsync` 를 바로 부르지 말 것** — 로고가 사라졌다 다시 나온다(2초 안전장치만 있다).
- **누르는 것은 `src/ui` 의 `PressableScale`**(0.96 + 스프링 + 진동) — `TouchableOpacity` 는 쓰지 않는다(2026-11-15 전부 옮김).
  카드 · 줄은 `scaleTo={PRESS_SCALE.card}`, 고르는 칩 · 날짜는 `haptic="select"`. disabled 면 0.4 로 흐려진다 — 꺼진 모양을 따로 그리면 `dimDisabled={false}`.
  진동은 `haptic.select/tap/set/success/warn/error` 뜻으로만
  부른다(`src/ui/haptics.ts` 표). 스프링 · 시간 값은 `src/ui/motion.ts` 에서 가져다 쓴다.
- **운동 화면(SessionPlayer)의 시트는 손가락을 따라온다** — 영상 · 손잡이 · 휴식 칸을 세로로 끌면 `pos`(0 영상 펼침 ~ 1 세트 칸 올림)가 움직이고
  놓으면 스프링으로 붙는다(빠르게 튕기면 그 방향, 멈췄다 놓으면 절반 기준). 영상은 같은 플레이어가 작은 칸으로 줄어든다(다시 만들지 않는다).
  끄는 자리 안의 버튼은 그대로 눌린다(세로로 움직일 때만 시트가 가져감). 웹은 그 자리에 `touchAction: 'none'` 이 있어야 터치로 끌린다.
  화면은 아래에서 올라오고, 완료 화면은 숫자가 차오르며 폭죽(`celebrate`), 탭 바는 판이 미끄러진다 — 새 화면도 이 문법(`src/ui/motion.ts`)으로.
- **운동 탭 그날 루틴 직접 고치기(12/20)**: Day 를 누른 화면에 '종목 추가'(운동 중 '종목 추가'와 같은 고르기 시트 `src/components/ExercisePicker.tsx`, mode 'plan') · '편집'(↑ ↓ 순서 · 빼기, 하나는 남는다). 계산은 `src/utils/planEdit.ts`(붙인 묶음 addons 의 종목을 빼면 묶음 목록에서도 뺀다) — 화면은 바로, `savePlan` 은 뒤에서(실패하면 알림). 규칙 · 새 칸 없음(ids 만 바뀜).
  운동 중에는 아래 종목 칸을 **길게 누르면** 앞으로 · 뒤로 한 칸(`reorderEx`, 이번 운동에서만 — 안드로이드 알림 창은 버튼 셋까지라 둘만).
- **휴식 끝 알림(12/20)**: 휴식이 시작 · 바뀔 때 끝나는 시각에 로컬 알림을 예약(`scheduleRestAlert` · `cancelRestAlert`, `src/services/reminders.ts`) — 유튜브 · 넷플릭스를 보다가도 위에 뜨고 떤다. 안드로이드 채널 `rest-v1`(HIGH · 진동), 앱을 보고 있으면 띄우지 않는다(알림 핸들러가 tag `rest-end` 를 거른다 — 화면 안 진동이 대신). 권한은 처음 휴식이 시작될 때 한 번(`mt-rest-notif-asked`).
- **스토어 최신 버전 알림(12/22)**: 관리자 탭 › '스토어 최신 버전 알림'(`app/profile/app-version.tsx`)에 iOS · 안드로이드 공개 버전을 넣으면 `appConfig/main.storeIos · storeAndroid · storeForce` 에 저장 → 깔린 빌드 버전(`Updates.runtimeVersion`, 정책 appVersion)이 더 낮은 앱에 `StoreUpdate` 창이 실시간으로 뜨고 버튼이 스토어 앱으로 보낸다. 운동 중이면 끝난 뒤. `storeForce` 면 닫기 없음, 아니면 '나중에' 를 누른 버전은 7일 뒤 다시(더 새 버전이면 바로, `src/utils/askLater.ts`). 규칙(appConfig 쓰기 키)도 같이 바뀌었다.
- **빈 세트 ✓(12/21)**: 무게 · 횟수를 안 넣고 ✓ 를 눌러도 막지 않는다 — 지난 기록 → 앞 세트 값 → 처방 횟수 첫 숫자(`targetReps`, 무게는 빈 칸=맨몸 표기) 순으로 채워 완료. 숫자는 운동 중 · 끝낸 세트에서도 언제든 고친다.
- **뒤로 쓸어 넘기기(12/23)**: 루트 스택의 `onboard` · `tabs` · `project` 는 `gestureEnabled:false`(`app/_layout.tsx`) — 중첩 스택(`app/project/_layout.tsx`) 화면에서만 끄면 그 스택의 첫 화면에서 루트가 통째로 pop 된다. 안드로이드 뒤로 키는 탭에서 홈 → 앱 종료(`app/tabs/_layout.tsx`), 온보딩에서는 앞 질문으로(`OnboardFlow`). 온보딩 첫 진입은 `onboardSave` 로 하던 자리에서 이어 간다. 온보딩 중에도 `sources` 는 열린다(라우팅 가드).
- **주 1 ~ 7일(12/23)**: `days` 는 1 ~ 7(`DaysPicker` 한 줄 7칸). 1일 = `G_FULL`/`H_FULL`, 7일 = 6일 + `G_CORE`/`H_CORE`. 서버(`functions/src/index.ts` · `bodyProject.ts`)와 `firestore.rules` 도 1..7 — 규칙 · 함수 배포가 코드푸시보다 먼저다(안 하면 1일 · 7일 저장이 거절).
- **쉬운 푸시업 · 홈 기구(12/23)**: `kneepushup`(무릎 푸시업, 영상은 `MEDIA_ALIAS` 로 푸시업 것을 빌림 — `src/data/mediaAlias.ts`, 전용 영상이 올라오면 그 줄만 지운다). `easyOf(p)`(입문 + 여성 또는 BMI 27↑)면 홈 푸시 자리에 `EASY_PUSH` 를 먼저 쓰고 일반 푸시업류(`EASY_SKIP`)는 뺀다. `backext` 는 `pl:['gym']` — 홈 루틴 · `BW_FILL` 에 넣지 않는다.
- **세트 시작 · 하는 중(12/26 대표)**: 큰 버튼은 상태를 따라간다 — 휴식 중 'N세트 시작'(테두리, 누르면 휴식이 끝난다) → 휴식 끝 'N세트 시작'(빨강) → 하는 중 '세트 완료'(빨강). 판정은 `src/utils/setPhase.ts` 한 곳, 시작 시각은 `session.setOn`. 하는 중에는 휴식 칸이 흰 테두리 + 'N세트 하는 중' + 흐른 시간이고, 눌러서 시작했으면 6초 동안 '힘내요!'. **하는 중이 되는 길은 [시작]을 누르는 것뿐이다(12/31 대표: "아직 시작도 안 눌렀는데 '세트 완료'로 바뀌어버리네").** 시간이 지나도, 무게 · 횟수를 바꿔도, 화면의 [건너뛰기]를 눌러도 'N세트 시작' 그대로다. 굴림자 · 숫자판의 빨간 버튼은 `padAct`: 세트 차례면 'N세트 시작', 하는 중인 그 세트면 '세트 완료', 쉬는 중 · 다른 세트 · 끝낸 세트면 '확인'(닫기만). 시작 버튼이 없는 알림의 [휴식 끝내기]만 시작까지 한다.
- **운동 잠깐 접어 두기(12/26 대표)**: 왼쪽 위 ⌄ · 안드로이드 뒤로 가기 = 묻지 않고 접는다(`src/stores/sessionDock.ts`). `SessionPlayer` 는 지우지 않고 아래로 내려만 둔다 — 휴식 시계 · 진동 · 알림 · 잠금 화면 표시가 거기서 돈다. 탭 바 위 한 줄(`session/SessionMini`)을 누르면 돌아온다. 끝내기 · 저장하지 않고 나가기는 오른쪽 위 [끝내기] 한 곳. 접어 둔 동안 탭의 '시작'은 '돌아가기'가 된다.
- **굴림자의 `contentOffset` 은 처음 값 하나로 고정한다(12/26)** — 지금 값으로 주면 iOS 가 끌고 있는 눈금자를 그 자리로 되돌려 숫자가 앞뒤로 떨린다.
- **세션 입력 칸(12/23)**: 맨몸 종목(`eq` 가 `['bw']` 뿐)은 무게 칸을 숨기고 '+ 중량 추가'로만 연다, 처방이 '초'면 '시간(초)'. 지금 할 세트의 완료 칸은 글자 '완료', 세트 줄 위에 칸 이름 줄. 휴식 시간 기억은 12/21 것(`src/utils/restPref.ts` · `appStore.restByUser`, ±15초로 맞추면 종목별로 기억)을 그대로 쓴다 — 12/23 에 따로 만든 `stores/restPrefs.ts` 는 합치며 지웠다.
- **목표 · 내 정보(12/23)**: `TargetPanel` 은 몸무게 · 기간을 한 화면에서 같이 받는다(모드 전환 없음). `app/profile/edit.tsx` 는 키 · 체중 · 성별 · 나이가 바뀌면 `analyzeBody` 를 다시 돌려 저장하고(`refreshAnalysis`), 추천이 바뀌면 `/project?redo=1` 로 안내한다 — 안 돌리면 목표 카드 추천이 옛 몸 기준으로 남는다.
- **식단 탭(12/23)**: 기록은 탭 안에서 한다 — `GoalCard`(남은 kcal 링) · `MealLog`(날짜 ‹ › · 끼니 칩 + 글 한 줄 · 끼니 카드 · 줄을 누르면 `MealEditor`) · `MyPlan`(내 식단, 직접 적기 · AI 로 채우기, '이대로 먹었어요'로 기록). 글 기록은 서버 `aiCoach` 의 `mealText`(식품표 조회만, AI 없음 · 로그인만 필요). 카메라는 사진 기록 화면(`app/meal.tsx`, 맥스), 그 아래 '브랜드 · 음식 골라 담기'(`app/eat.tsx` 식사 가이드) · '최근 먹은 것'(`/eat?tab=recent`)으로 간다. 저장 · 지우기 · 서버 맞추기는 12/21 대기열(`services/mealSync` — `queueMealSave` · `removeMealEverywhere` · `flushPendingMeals`, `utils/mealRefetch`)을 그대로 쓴다. 지난 날 기록은 `saveMeal(..., date)`, 고치기는 `updateMeal`.
- **의견(12/23)**: 보낸 사람이 `app/profile/feedback.tsx` '내가 보낸 의견'에서 다시 보고, `status=='new'` 일 때만 고친다(규칙도 같음). 관리자 `reply`(보낸 사람에게 보임, 3000자)와 `note`(관리자만)는 다른 칸. 입구는 홈 오른쪽 위 '의견' · 설정.
- **기록 칸 하나로(12/23)**: 식단 탭 기록 칸(`MealLog`)에서 끼니를 고르고 글 · 카메라 · '브랜드 · 음식 골라 담기' · '최근 먹은 것' 중 하나로 담는다. 사진 기록(`/meal`) · 식사 가이드(`/eat`)는 주소로 끼니 · 날짜를 받는다(`?slot=저녁&date=2026-12-22`) — 고른 끼니 · 보고 있는 날에 담기고 식단 탭으로 돌아온다.
- **골라 담기는 검색 하나로(12/25, 대표 결정)**: `app/eat.tsx` 에는 장소 탭 · 브랜드 종류 · 음식 종류가 없다. 검색 칸에 적으면 브랜드 이름이면 그 브랜드 메뉴 전부(종류별 머리줄), 아니면 재료 · 식당 메뉴 · 모든 브랜드 메뉴에서 찾는다 — 규칙은 `src/utils/eatSearch.ts`(별명 `BRAND_ALIAS`, 앞에 보이는 브랜드 `BRAND_FIRST`, 한 글자는 재료 · 식당 메뉴만, 추가 토핑은 맨 뒤, 200줄까지). 줄의 `+` 는 그 자리에서 − 양 + 로 바뀌고 양을 누르면 숫자를 직접 적는다(`QtyCtl` — 담은 것 목록도 같은 것). 새 브랜드를 넣으면 흔히 줄여 부르는 이름을 `BRAND_ALIAS` 에 같이 넣는다.
- **추정치 브랜드(12/25)**: 영양성분을 공개하지 않는 16곳(본죽 · 이삭토스트 · 네네치킨 …)은 식약처의 같은 종류 음식 값 × 보통 1인분 무게로 추정해 넣었다(`s: 'e'`, `EatItem.ke`). 화면에는 늘 '약 … · 추정치'와 이유(`EST_WHY` · `EST_NOTE`), 기록에는 `approx`. 추정 단백질은 추천 순위에 쓰지 않는다. 만드는 법은 `scripts/food-db/README.md`. 한 판 · 한 마리 · 한 통 메뉴의 `+` 는 피자 1/4, 나머지 1/2 부터 담는다.
- **12개월 감량 카드(12/23 대표 결정 · 12/25 합침)** — 감량 → 고정 3개월 → 남는 달은 린매스업(`projection.ts CUT_CARD_MONTHS · cutCardTrack`). 끝에서 체중이 조금 다시 늘어 '끝 몸'은 감량 막바지에 이미 지나친 몸이다. 그래서 도착을 둘로 본다(`src/utils/reach.ts`):
  감량 목표 `cutDone` → 서버가 `cutDoneAt` 을 적고 고정할 몸을 지키는 칼로리로 · 목표 몸 `goalReached(…, month)` 은 린매스업 달에만. **`goalReached` 를 부를 때 지난 개월을 꼭 넘긴다**(모르면 이런 계획은 '아직'으로 나온다). 코치의 '지금 단계'도 같은 값을 읽는다(`coach/context.ts done`).
  앱과 functions 를 같이 내보내야 한다 — 한쪽만 나가면 카드의 개월 수와 서버가 만든 프로젝트가 어긋난다.
- **내 음식 · 내 레시피(12/25)** — `app/my-food.tsx`(만들기 · 고치기), 계산 `src/utils/myFoods.ts`(순수), 저장 `src/services/myFoods.ts`(기기 먼저 → Firestore `myFoods/{uid}` 문서 하나에 합치기, 새로 고친 쪽이 이김, 지운 표시 유지).
  골라 담기에서는 '다시 담기'(Reused)와 같은 길로 담기고, 글로 적기는 이름이 통째로 같을 때만 내 음식 값을 쓴다(`matchMyFood`). 레시피는 열량 있는 재료 모두에 값이 있는 성분만 더한다(모르면 비움). 규칙 배포 전에는 기기에만 남는다.
- **영양성분표 사진 읽기(12/25, 기본 꺼짐)** — 서버 `functions/src/labelPhoto.ts`, 앱은 my-food 화면의 '영양성분표 찍어서 채우기'. AI 는 적힌 숫자를 옮기기만 하고, 표의 % 로 검산해 안 맞는 줄은 '확인해 주세요'. 저장은 회원이 확인한 뒤. 맥스 · 사진 기록과 하루 한도 공유.
  스위치 `serverConfig/labelPhoto { enabled: true }` — **개인정보처리방침 1.6 시행 + 실제 표 사진으로 읽기 시험을 한 뒤** 켠다(12/25 현재 실제 모델로 읽혀 보지 못했다).
- **1.1.3 두 갈래 합침(12/23)**: 12/19 ~ 12/22 밀프 쪽 1.1.3 테스트 작업(`claude/build-1.1.3`, 75커밋 — 식사 가이드 · 최근 먹은 것 · 휴식 기억 · 증량 제안 · 검수 수정)이 GitHub 에 없는 채로 main 에서 '전면 개선'을 따로 했다. 합칠 때 겹친 곳은 밀프 쪽(테스터가 쓰던 코드)을 바탕으로 두고 12/23 것을 얹었다 — 운동 화면(`SessionPlayer`) · 코치 대화 지우기 · 휴식 시간 · 사진 기록 화면은 밀프 쪽, 식단 탭 구성 · 주 1 ~ 7일 · 무릎 푸시업 · 뒤로 쓸어 넘기기 · 의견 목록은 12/23 것. **작업을 마치면 그날 GitHub 에 푸시한다 — 빌드 · 코드푸시 · 함수 배포는 푸시한 커밋으로만.**
- 장식으로 계속 도는 애니메이션은 `useReducedMotion()` 이면 멈춘다. 휴식 고리처럼 정보인 것은 움직인다.
- 숫자 글꼴은 `FONT.num`(Barlow Condensed). 본문은 시스템 글꼴.
- 웹: 정적 HTML 은 다크로 미리 그려진다. 라이트인 사람은 `app/+html.tsx` 스크립트가 화면을 가려 뒀다가 루트 레이아웃이 연다.
  `Font.loadAsync` 같은 클라이언트 전용 호출을 파일 맨 위에 두면 웹 정적 렌더링이 깨진다 — effect 안에서.

## 다국어 — 한국어 · 영어 (2026-12-05)

대상은 한국에 사는 영어 사용자 — 음식 · 기구 · 단위(kg · kcal)는 그대로, 글자만 바꾼다. 기획 · 결정: claude.ai 프로젝트 `claude/militarytracker-i18n-plan.md`.

- **한국어 문장이 열쇠**(`src/i18n/index.ts`, 사전 `src/i18n/en/{ui,data,form}.json`). `src/components/Text` 가 글자가 사전에 통째로 있으면 바꿔 그린다 —
  `<Text>다시 시도</Text>` 는 코드를 안 고쳐도 영어가 된다. 사전에 없으면 한국어 그대로 보인다.
- 값이 끼는 문장은 `t('하루 {kcal}kcal', { kcal })`(끼는 값이 한국어 데이터 — 종목 · 요일 이름 — 면 그것도 사전에서 바꾼다). 단수/복수는 `plural`, 날짜 · 숫자는 `fmtDate` · `fmtNum`.
  **Text 를 안 지나는 글자**(placeholder · accessibilityLabel · 네이티브 Alert · 알림 · Face ID 문구 · `Animated.Text`)는 `t()` / `tr()` 로 감싼다.
- **`t()` 를 파일 맨 위(모듈이 읽힐 때)에서 부르지 않는다** — 그 순간 언어에 묶인다. 렌더 중에.
- 엔진(`src/utils` = 서버 복사본)에는 t() 가 없다 — 엔진이 만드는 문장은 `src/i18n/patterns.ts` 정규식으로 바꾼다. 엔진 문장을 바꾸면 패턴도.
- **글자를 더하거나 고치면 `npm run i18n:check`** — 빠진 사전 · t() 로 바꿀 곳 · 영어 금지어를 찾는다(기준 0). 일부러 안 바꾸는 글자는 줄 끝 `// i18n-skip` 또는 `scripts/i18n-skip.json`.
  여러 개를 한꺼번에 번역할 때는 `node scripts/i18n-merge.mjs pick|merge`(번호 붙인 묶음, `scripts/i18n/` 은 gitignore).
- 언어 고르기: 설정 › 화면 '언어 · Language'(기기 설정 / 한국어 / English) · 로그인 화면 오른쪽 위. 고른 값은 기기에(`mt-lang`), 없으면 기기 언어(ko 로 시작하면 한국어).
  바꾸면 루트 `<Stack key={lang}>` 이 화면을 다시 만들고 보던 화면으로 돌아온다. 단위 테스트는 `MT_LANG=ko` 고정(scripts/test.mjs).
- **서버(AI)**: 앱이 요청마다 `lang` 을 보낸다(aiCoach · aiPlan · aiDiet · bodyCheckinReport — 프로필에 저장 안 함). 코치 고정부(캐시)는 한국어 그대로,
  턴마다 `LANG_BLOCK_EN` 을 붙여 영어로 답하게 한다. 코드가 고르는 문장(안전 안내 · 응원 · 경고 · 신호 `sayEn`)은 `functions/src/coach/en.ts`.
  영어 의도 분류도 같은 파일(EN 정규식). 식단 카드 음식 이름 · 단위는 서버가 한국어로 맞추고 앱이 tr() 로 보인다. 영어 확인: `node scripts/coach-eval/run-en.cjs`.
- 웹뷰(사진으로 내 몸 맞추기)는 `lang` 을 `window.__MT_PF` 로 받는다 — hosting 배포가 있어야 앱의 그 화면도 영어.
- 아직 한국어: 앱 이름, 스토어 등록정보 · 약관 · 개인정보처리방침 본문, 운동 영상 속 말.

## Firebase 읽기 · 쓰기 (`src/services/session.ts`)

- **앱 시작은 기기 캐시(appStore persist)로 연다.** 서버 응답을 스플래시 앞에 두지 않는다.
  RN 의 Firestore 는 디스크 캐시가 없고 메모리뿐이라, 재시작 뒤 화면은 appStore 캐시가 맡는다.
- **`users/{uid}` 는 세션이 `onSnapshot` 으로 구독한다.** 화면에서 getDoc 으로 다시 읽지 말고 `useAuthStore` 의 user 를 쓴다.
  users 문서를 쓰면 구독이 새 값을 넣어 준다(`patchUser` 는 즉시 반영용). 쓸 때마다 구독에 읽기 1건이 붙으니
  자주 바뀌는 값을 users 문서에 넣지 않는다(lastLoginAt 도 12시간에 한 번).
- **기록 · 체중은 `createdAt >` 증분**(새 것이 없어도 쿼리당 읽기 1건) + 사흘마다 전체(`syncMarks`).
  새 컬렉션을 붙일 때도 같은 방식으로. 합치기는 `src/utils/merge.ts`.
- **진행 중인 프로젝트는 앱을 켤 때(웹은 새로고침) · 30분 넘게 뒤 돌아올 때 서버와 맞춰 본다**(`syncBody` · 읽기 최대 3건, 12/1 · 12/28) — 기기 캐시가 어긋나면 사흘 동안 옛 프로젝트가 남았고, 켜 둔 앱에는 다른 기기에서 한 체크인이 안 들어왔다.
  웹은 다른 창이 저장본(`mt-app-store`)을 바꾸면 이 창도 다시 읽는다(`appStore.ts` storage 이벤트).
  **서버 답으로 기기 값을 덮어쓰는 조회는 `getDocsFromServer`** — 오프라인에서 `getDocs` 는 실패가 아니라 빈 결과를 줘서, 그대로 믿으면 기기 값이 지워진다(12/4 `bodyService`).
- **오늘 먹은 끼니도 같은 때 오늘 것만 읽는다**(`syncMealsToday`, 12/28) — 식단 탭을 열기 전에는 다른 기기에서 적은 끼니가 오늘 · 코치 탭에 없었다. 지난 날들은 그대로 식단 탭이 맞춘다.
- **탭 화면은 켜 둔 채 자정이 지나도 떠 있다** — '오늘'을 쓰는 화면은 `useToday()`(또는 `useCareDay()`)로 읽고, 날짜로 계산하는 `useMemo` 에는 그 값을 같이 넣는다(12/28 — 월요일 아침 내 몸 탭이 지난주 세트를 '이번 주'로 보였다).
- **체중 기준**: 온보딩 · 내 정보에서 체중을 넣으면 `weights` 에 `src: 'profile'` 기록이 남고(`services/profileWeight.ts`), 추세(`trendWeight`)는 그 기록부터 다시 잰다.
  식단 탭의 유지 칼로리 · BMI 는 하루 목표와 같은 체중(프로젝트 중이면 이번 달 예상 체중)으로 계산한다.
- **사용자가 만드는 문서 id 는 `stableDocId(uid, createdAt)`.** 재시도해도 같은 문서를 덮어써 중복이 없다 — addDoc(무작위 id) 금지.
  쓰기는 `withTimeout` 으로 감싼다(오프라인에서 SDK 의 쓰기 Promise 는 끝나지 않는다).
- **로그아웃 · 계정 삭제는 `logoutUser` · `deleteUserAccount`.** 구독을 먼저 끊어야 권한 오류가 안 나고,
  서버가 지운 users 문서를 "없음"으로 보고 다시 만들지 않는다.
- 구독(PRO) 판정은 문서의 `sub` + `isProSub`. `subStatus` 콜러블은 만료됐는데 문서가 아직 pro 일 때만 부른다.

## 내 변화 프로젝트 (체형 예측 → 결제)

명세: "아바타 체형 변화 예측 기능 — 개발 인수인계 명세 v1" + 대표 피드백 10/31 · 11/1. 흐름(2026-11-01, 12단계 — 질문 하나에 화면 하나):
성별 → 나이 → 키 → 체중 → 현재 체형(허리 권장 · 인바디 선택) → 경력 → 장소 → 일수 → 식사 → 신경 쓰이는 부위(`profile.focus`)
→ 계산 `/project/analysis`(약 7초, 문구는 '분석'이 아니라 '계산') → 지금 내 몸 `/project/compare` → 카드 4장 `/project`
→ 결제 `/subscribe?f=body_project&project=<strategy>` → `/project/start` → 홈 카드 · MY 맨 위 내 몸 · 4주 체크인 `/project/checkin`.
목표를 직접 고르는 단계와 습관 경로는 없다 — 목표는 엔진 추천 카드(`recommendedStrategy`).
O6~O8 은 `/project` 아래라 온보딩이 끝난 뒤에도 홈에서 다시 연다(라우팅 가드가 온보딩 중에도 `/project` 를 허용).

- **숫자는 엔진만 만든다** — `src/utils/bodyComp.ts` · `projection.ts` · `bodyAnalysis.ts` · `src/data/archetypes.ts`(결정론적,
  `ENGINE_VERSION` 기록). 서버 복사본 `functions/src/engine/` — 고치면 `npm run engine:sync` 후 `npm test`
  (명세 3-6 예시 A~E 가 소수 1자리까지 같아야 한다). 표시 반올림은 `roundTo`(검산표와 같은 "딱 절반이면 짝수 쪽").
- **AI 는 숫자를 못 바꾼다** — 온보딩(O1~O8)에서는 AI 호출 0회. `projectStart` 는 AI 없이 저장된 입력으로 서버가 다시 계산,
  `aiPlan`/`aiDiet` 에 projectId 를 주면 서버가 숫자를 정하고 식단 끼니별 kcal 은 서버가 덮어쓴다. 프롬프트 공통 규칙 `GUARD`.
- 결제 전에도 예상 몸 · 숫자는 전부 보인다(블러 금지, `예상` 배지, 고지 문구). 18개월 안에 못 가면 "목표의 N% 지점".
- 저장: `bodyAnalyses`(본인) · `checkins`(본인, 판정은 `aiReport` 가 다시) · `bodyProjects` · `bodyReports`(서버만).
  기기 캐시가 원본처럼 쓰이고 서버에서는 사흘마다 · 새 기기에서만 받는다(`session.ts` syncBody). 계정 삭제가 네 컬렉션을 지운다.
- 진행 중인 프로젝트가 있으면 `calcBodyStats(p, weights, project)` 의 칼로리 · 단백질은 지금 단계(감량/린벌크/유지) 값.
- 아바타: 남성 · 여성 모두 **3D**(`src/components/body/avatar3d/`, 모델 + 모프 4개 + 텍스처 jpg, 만드는 법 `scripts/AVATARS.md`).
  **남성 = 밀프 원본 모델**(클라이언트가 조각한 셰이프 키 .blend, 2026-11-10) → `scripts/avatar-mf-keys.py` 로 mus_down 보강 + 근육 결을 지우는
  `soft` 키 추가 → `build-avatar-3d.py --arm-angle 6`. 기본 몸 F1.6M4(`morph.ts` BASE), soft 세기는 `softFor()`(체지방↑ · 근육↓ 에서 1).
  여성 = MakeHuman(CC0) + 진짜 체중 · 근육 타깃(`scripts/build-avatar-female.py`/`build-avatar-mh.py`, 기본 몸 F2M3). 힘 뺀 선 자세, 손바닥은 허벅지 쪽.
  재질은 무광 클레이(roughness 0.78), 테두리 빛 약하게, AO 는 살에 따라 약하게, 밝은 화면 노출 1.0 · 어두운 화면 0.75, 기본 각도 3/4(`DEFAULT_YAW`).
  모델을 바꾸면 `scripts/avatar-review/` 로 25칸 시트를 뽑아 본다(2026-11-15 모델 전권 위임 — 밀프 검수 없이 진행).
  **체형 축(2026-11-15)**: 모프 `belly · lower · mus_bias · shoulder · pelvis · fat_xl` 추가(남 `scripts/avatar-shape-axes.py`, 여 `build-avatar-mh.py` AXES) —
  `morph.ts` `Shape` · `morphFor(sex, c, shape)`, `AvatarView shape` prop. 값 0 이면 예전 그림 그대로.
  **내 몸 맞추기(2026-11-15)** `/project/fit`(MY › 내 몸 카드의 '내 몸과 다른가요? 맞추기'): 배 · 엉덩이/허벅지 · 근육이 붙은 곳 · 어깨 · 골반을 보고 골라
  `profile.bodyShape`(다섯 축 전부 숫자로 — saveProfile 이 merge 라 축을 빼면 서버에 옛 값이 남는다)에 저장. **그림 전용 — 엔진 숫자에는 안 들어간다.**
  **12/4: 칸 대신 막대**(`src/ui/Slider.tsx` — 눈금 = 예전 칸 값, 사이 값도 0.05 단위로. 가로로 끌 때만 잡고 세로는 스크롤에 넘긴다). 고도 체지방(xl)일수록 배 집중은 덜 먹인다(`morphFor` — 배 끝이 뾰족해지고 남성 허리띠가 튀어나와서).
  **12/4: 사진으로 내 몸 맞추기(웹은 바로 · 앱은 웹뷰가 든 nativeRev 3 빌드부터, '시험 중' 표시는 12/25 에 뺌 — Apple 2.2)** — `app/project/photo-fit.tsx`. 정면 · 옆 사진 두 장 → 브라우저 안에서 윤곽(MediaPipe, `src/services/photoFit/`) → 3D 몸을 윤곽에 맞춰(`src/utils/photoFit/`) 배 · 하체 · 골반 막대 값을 정한다. **그림만 바꾼다**: 체지방 · 칼로리는 엔진 그대로, 허리는 "약 N cm"로 보여 주고 사용자가 '내 몸 다시 계산'의 허리 칸에서 확인해야 바뀐다. 사진은 올리지도 저장하지도 않는다. '분석 · 스캔 · 측정'이라는 말은 쓰지 않는다(맞추기 · 어림). 합성 검증만 했고 실제 사람 사진 정확도는 아직 모른다(스토어 출시 전이라 먼저 열었다) — 스토어에 내기 전에 `scripts/body-fit-eval/README.md` 3절을.
  사용자 자신의 몸을 그리는 `AvatarView` 에는 `own`(+ 있으면 `bfPct`)을 준다 → `morph.ts shapeAt()` 이 좌표에 맞게 입힌다
  (배 · 하체 살은 살이 빠지면 같이 줄고, 어깨 · 골반 · 근육 분포는 그대로, 지도 끝 너머 체지방은 `bfPct` 에서). 목표 체형 카드(StepGoal)처럼 남의 몸에는 주지 않는다.
  `firestore.rules validProfile` 에 `bodyShape` 가 있다 — **이 기능이 든 앱을 내보내기 전에 규칙을 먼저 배포**(안 하면 프로필 저장 전체가 거절된다).
  `stage.ts modelBox()` 는 예전 키만으로 모델 키를 잰다(모프가 늘어도 화면 속 몸 크기가 안 바뀌게) — 새 모프를 `SIZE_KEYS` 에 넣지 말 것.
  웹 = three.js(`engine.web.ts`, 모델 `avatar_m.glb` meshopt), 앱 = expo-gl GLView + three.js(`engine.native.ts`, 모델 `avatar_m_native.glb`
  — meshopt 해제기가 WebAssembly 라 Hermes 에서 못 씀). 장면 · 조명 · 움직임은 `stage.ts` 한 벌. 앱에서 GL 초기화가 한 번이라도 실패하면
  그 뒤로는 2D(`markBroken`). expo-gl 은 네이티브 모듈 — 앱에 반영하려면 새 빌드.
  `AvatarView` 에 `coord`(엔진 연속 좌표)를 주면 그 몸, `live` 면 손으로 돌리는 뷰어(좌표가 바뀌면 몸이 서서히 변함).
  three.js 는 `avatar3d/kit.web.ts` 하나로만 가져온다 — 다른 곳에서 three 를 import 하면 메인 번들에 섞여 웹 첫 로딩이 무거워진다.
  **three r163+ × expo-gl**: expo-gl 의 WebGL2 컨텍스트가 `instanceof WebGLRenderingContext` 라 three 가 "WebGL 1 미지원" 으로 멈춘다 —
  `engine.native.ts` 의 `makeRenderer` 가 생성하는 동안만 전역 이름을 치운다(지우지 말 것). 앱에서 3D 가 꺼지면 MY 탭 맨 아래에 이유가 작게 나온다(`avatar3DError`).
  **3D 를 기다리는 동안(첫 방문 · 느린 연결)은 미리 찍은 정지 이미지**(11/29) — `assets/avatar/stills/{m|f}_F{n}M{n}_{D|L}.png`
  (성별 × 25칸 × 어두움/밝음, 배경 투명 240×360, 128색) · 목록 `avatar3d/stills.ts`, `AvatarView` 의 `Wait` 가 쓴다. 체형 축은 반영 안 함(칸 중심 몸).
  **모델 · 조명 · 카메라를 바꾸면 다시 찍는다**: `scripts/avatar-review` 에서 README 대로 app.js · 서버를 띄운 뒤 `node stills.cjs out/stills` → 128색으로 줄여 assets 에.
  3D 가 없으면(WebGL · GL 불가) 칸 프리셋 `src/data/avatarGrid.ts` → 회색 실루엣(`Silhouette`) 순서.
- 프로 혜택 문구(O8 "이 몸을 만드는 도구": 코치 하루 10회)는 서버 한도(`functions/src/quota.ts`)와 같아야 한다.
- 콜러블 배포 이름은 `bodyProjectStart`(명세의 projectStart) · `bodyCheckinReport`(aiReport). **콜러블의 공개 호출 설정은
  처음 만들 때만 적용된다** — 첫 생성에서 실패하면 재배포로 고쳐지지 않고 403 이 남는다.
  지금 배포 계정(MCP · CLI)으로는 새 콜러블 생성 때 이 설정이 매번 실패한다 → 새 콜러블을 추가하면 프로젝트 소유자가
  Cloud Run 콘솔에서 그 서비스의 보안 탭 → "공개 액세스 허용" 을 한 번 켜야 한다(기존 함수 업데이트는 영향 없음).
  배포 뒤 `curl -X POST …/함수 -d '{"data":{}}'` 가 401(로그인 필요)인지 확인할 것 — 403 이면 그 상태다.
- **서버 깨워 두기(12/13, `functions/src/warm.ts` `warmCallables`)**: 5분마다 사람이 기다리는 콜러블 6개를 두드려 첫 요청 지연(1.7~2.1초)을 없앤다 — 상시 대기(minInstances) 3대 월 약 5만원 대신 사실상 0원.
  예약 작업 `firebase-schedule-warmCallables-asia-northeast3`(`*/5 * * * *` Asia/Seoul). 확인: 로그에 warmcallables 요청이 5분마다 · 각 콜러블 curl 이 0.2~0.4초.
- **배포 계정 권한(12/13)**: pobredward 는 '편집자'만 있어서 Cloud Run 서비스의 호출 권한(`run.services.setIamPolicy`)을 못 바꿨다 — 새 콜러블 403 · 예약 함수 배포 실패의 원인.
  12/13 소유자 계정으로 pobredward 에 **'Cloud Run 관리자'** 를 더했다 → 위 '공개 액세스 허용' 수동 단계는 이제 필요 없을 것(다음 새 콜러블 때 401 확인으로 검증).

## git push (Claude 세션용)

**기기 두 대(2026-11-29)** — M4 `/Users/sunwoongshin/Dev/militarytracker` · M1 `/Users/edwardshin/Dev/militarytracker`. 배포 키(`.git/claude_deploy_key`)는
**M4 키를 M1 에 복사해 두 대가 같이 쓴다**(11/29 — GitHub 웹 로그인이 2단계 인증 코드를 요구하는데 받을 수단이 없어 새 키를 등록하지 못함).
한 대를 잃으면 GitHub Deploy keys 에서 이 키를 지워야 한다(로그인 필요). 세션을 시작하면 먼저 pull,
기기를 떠나기 전에 커밋 · 푸시. `node_modules` 는 각 맥 터미널에서 `npm install`(Claude 셸은 리눅스라 거기서 설치하면 맥에서 안 돈다).

맥의 키체인은 Claude 가 도는 리눅스 VM에서 보이지 않는다.
대신 이 저장소 전용 **배포 키**를 `.git/claude_deploy_key` 에 두었다
(`.git` 내부라 커밋되지 않는다). push 는 이 명령으로 한다:

```bash
GIT_SSH_COMMAND="ssh -i $PWD/.git/claude_deploy_key -o IdentitiesOnly=yes" \
  git push git@github.com:militaryfriends/militarytracker.git main
git fetch origin        # origin/main 추적 참조 동기화 (위 push 는 갱신하지 않음)
```

원격 URL 은 일부러 HTTPS 그대로 두었다 — 맥에서 쓰던 `git push` 방식을 바꾸지 않기 위해서다.
키 폐기는 GitHub 저장소 Settings → Deploy keys 에서 삭제.

커밋 작성자는 **`Sunwoong Shin <pobredward@gmail.com>`** (GitHub 에 밀프 개발자로 등록된 계정, 2026-10-15 부터).
VM 에는 git 사용자 설정이 없으니 `git -c user.name="Sunwoong Shin" -c user.email="pobredward@gmail.com" commit …` 로 한다.
VM 은 연결 폴더에서 파일을 지울 수 없어 git 이 `.lock` 파일을 남길 수 있다 — 끝나고 `find .git -name '*.lock'` 로 확인해
`.git/stale-…` 로 mv 해 둔다(남겨 두면 맥에서 git 이 "File exists" 로 멈춘다).

## 웹 배포 (Claude 세션용)

- 맥 `node_modules` 는 macOS용이라 리눅스 VM 에서 `expo export` 가 안 된다 → 클라우드 컨테이너에서 같은 커밋으로
  `npx expo export --platform web` → `dist` 를 tgz 로 맥에 보내 `dist/` 에 푼다(옛 dist 는 `.cache/` 로 mv — 삭제 권한 없음).
- 배포는 맥의 Firebase MCP(`firebase_deploy only=hosting`, 로그인 pobredward@gmail.com). **먼저 project_dir 을 이 저장소로,
  active project 를 `military-tracker-96bdd` 로 바꾼다** — 기본값이 smiscamp 라 그대로 두면 다른 프로젝트에 배포된다.
  끝나면 project_dir 을 **그 기기의** `~/Dev/smiscamp`(M4 `/Users/sunwoongshin/Dev/smiscamp` · M1 `/Users/edwardshin/Dev/smiscamp`) 로 되돌리고, **따로 한 번 더** active project 를 `smiscamp-bacba`
  로 맞춘 뒤 `firebase_get_environment` 로 확인한다(두 값을 한 호출에 바꾸면 다른 폴더에 이 프로젝트가 남은 적이 있다).
  기본 환경은 smiscamp(2026-10-26 부터 — SMIS Mentor 이관 후 메인). 예전 기본값 smis-mentor 로 되돌리지 말 것.
- `firebase.json` hosting 의 `site` 는 지우지 말 것 — 없으면 MCP 배포가 "no site name" 으로 실패한다.

## Expo Go (SDK 58, 2026-11-08)

- `npx expo start --go` 로 휴대폰 Expo Go(SDK 58)에서 연다. 3D(expo-gl)도 Expo Go 에 들어 있어 그대로 보인다.
  RevenueCat 은 Expo Go 에서 미리보기 모드(구매 · 복원 안 됨) — 결제 확인은 개발 빌드(`eas build --profile development`) · TestFlight.
- RN 0.88: ref 타입은 `TextInputInstance` · `ScrollViewInstance` · `ViewInstance`(`useRef<TextInput>` 은 타입 오류), `InteractionManager` 없음.

## 앱 코드 푸시 (EAS Update, 스토어 첫 빌드 1.0.0 부터)

스토어 심사 없이 JS · 화면 · 문구 · 이미지 같은 **JS 번들 안의 변경**을 이미 깔린 앱에 보낸다. 사용자는 다음에 앱을 켤 때 받는다
(`updates.checkAutomatically: ON_LOAD`, 기다리지 않음 → 그다음 실행부터 새 코드).

```bash
npx --yes eas-cli@latest update --channel production --environment production --message "무엇을 바꿨는지"     # 맥에서 (Expo 로그인 필요). 맥에 깔린 eas 는 옛 버전이라 eas.json 을 못 읽는다(1/1)
```

- 빌드 채널: production · preview · development (`eas.json`). 스토어 빌드는 production 채널을 본다.
- `runtimeVersion` 정책은 `appVersion` — **같은 앱 버전(app.json `version`)의 빌드에만** 업데이트가 간다.
- **네이티브가 바뀌면 코드 푸시로 못 보낸다**: 네이티브 모듈 추가 · 업그레이드(npx expo install 로 새 패키지), Expo SDK 올림,
  app.json 의 아이콘 · 스플래시 · 권한 · 플러그인. 이때는 `version` 을 올리고 스토어 빌드 → 옛 버전 앱에는 그 업데이트가 안 간다.
  버전을 안 올리고 네이티브가 필요한 JS 를 보내면 옛 앱이 그 모듈을 못 찾아 깨진다.
- 스토어 · TestFlight 빌드(1.0.0 부터, production 채널)는 전부 expo-updates 가 들어 있다. 2026-10-15 이전의 옛 개발 빌드만 코드 푸시를 못 받는다.
- **바로 적용(2026-11-25)**: `eas update` 가 끝난 뒤 관리자가 아래 탭 '관리자'(관리자 계정에게만 보임, `app/tabs/admin.tsx`) › '방금 올린 코드푸시 모두 적용' 을 누르면
  `appConfig/main.otaRequiredAfter` 가 지금으로 바뀌고, 켜져 있는 앱(`src/components/OtaUpdater.native.tsx`)이 실시간으로 알아채
  새 코드를 받아 '새 버전 적용 중' 을 잠깐 보이고 다시 켠다(운동 중이면 끝난 뒤). 누르지 않아도 뒤에서 받아 두었다가 30분 넘게 쉬고 돌아오면 적용.
  SMIS CAMP 앱(smiscamp)과 같은 방식이지만 **설정 문서 · 규칙은 이 앱의 Firebase(military-tracker-96bdd)에 따로** 있다 — 섞지 말 것.
  이 기능 자체도 코드푸시로 들어가므로, 처음 한 번은 예전처럼 껐다 켜야 깔린다.
  **새로 깐 앱(12/16)**: 첫 실행은 항상 스토어 빌드 안의 옛 코드다. 1.1.2 빌드의 OtaUpdater 는 켤 때 받는 중에 설정 문서가 오면 적용을 놓쳐서(고침: 받기를 한 번만 하고 끝나면 다시 본다)
  첫 실행이 끝까지 옛 코드였다 — 서버 예약 함수 `otaNudge`(`functions/src/otaNudge.ts`)가 appConfig/main.updatedAt 을 20초마다 건드려 옛 OtaUpdater 도 받기가 끝나면 다시 켜게 한다.
  2027-02-01 에 저절로 멈춘다(NUDGE_UNTIL) — 1.1.3 이 퍼지면 함수째 지운다. 관리자 버튼이 눌려 있어야(otaRequiredAfter 가 그 앱 코드보다 새것) 동작한다.
  **⚠️ 1.1.4 스토어 빌드가 쓰이는 동안은 누르지 않는다(12/26)**: 그 빌드(195bef0 · 496dc5a)에 든 OtaUpdater 는 다시 켜기(`reloadAsync`)를 여러 번 불러 아이폰이 켜지다 꺼질 수 있고,
  새로 깐 앱의 첫 실행은 늘 빌드 안의 코드라 코드푸시로는 못 고친다. 버튼을 누르면 새로 깐 사람마다 첫 계산 결과(`/project/compare`)에서 다시 켜진다.
  그래서 12/26 19:10 에 `otaRequiredAfter` 를 12/26 00:31 → **12/25 19:00(KST)** 으로 되돌렸다(두 스토어 빌드보다 이른 때). 누르지 않아도 다음에 켤 때 새 코드가 적용된다.
  **12/31 저녁 바뀜**: 대표가 '설치하는 사람도 새 판을 보게' 버튼을 눌렀다(19:07). 그대로 두되 `otaNudge` 를 멈췄다(`NUDGE_UNTIL`) — 여러 번 켜지는 것은 이 5초 건드림이 겹칠 때였다.
  1.1.4 빌드 속 코드를 돌려 본 결과: 새 설치는 첫 계산 결과에서 한 번만 다시 켜진다(건드리면 약 28%가 두 번 이상). 인터넷이 아주 느려 가입을 마친 뒤에야 받기가 끝나는 폰은 두 번 켜질 수 있다. `otaNudge` 를 다시 켜면 안 된다.
  고침(다시 켜기 한 번만, 493c777)이 든 **1.1.5 빌드가 두 스토어에 나간 뒤** 이 줄을 지운다. 그 전에 꼭 눌러야 하면 급한 고침일 때만, 끝난 뒤 값을 12/25 19:00 으로 되돌린다.
- `eas update` 는 **맥에 체크아웃된 코드**를 보낸다 — 보내기 전에 브랜치(main)와 `git status` 를 확인한다. 모델(.glb) · 이미지도 같이 올라간다.
- 웹은 지금처럼 Firebase Hosting 배포(코드 푸시와 별개).

## 가진 기구 (2026-11-25)

- `profile.equip` — 헬스장은 남긴 GYM_KIT(바벨 · 덤벨 · 머신 · 케이블 · 스미스), 홈트는 HOME_KIT(덤벨 · 밴드 · 턱걸이바 · 벤치), 맨몸만 = `[]`. 맨몸만인 집의 등 칸은 영상이 있는 맨몸 등 종목(지금은 슈퍼맨, 수건 로우 · 문틀 로우 · 엎드려 랫풀다운은 영상이 올라오면 먼저)으로 채우고, AI 구성도 정석과 같이 모자란 날을 채운다(1/2, `noGear0102.test.ts`).
  없으면(예전 사용자) 예전 가정 그대로(헬스장 전부 / 홈트 덤벨 · 밴드 · 턱걸이바 · 벤치). `src/data/equipment.ts` 의 `kitOf` · `canDo`.
- 자동 루틴 · AI 루틴(conformToTemplates · planFromAI) 모두 `canDo` 로 거른다. 슬롯 후보가 다 빠지면 같은 부위 대체(템플릿 종목 안에서만), 그래도 없으면 슬롯 생략.
  쇼케이스 변형 · 위험 종목은 여전히 자동 루틴에 못 들어간다 — `src/utils/__tests__/planner.test.ts` 가 지킨다.
- **스쿼트랙 · 작은 헬스장 루틴(2027-01-02 대표, `smallGym0102.test.ts`)**: 랙은 '없다'고만 적는다(`NO_RACK = 'norack'`) — 예전 목록에는 랙 이야기가 없어 '없음'으로 읽으면 하던 바벨 스쿼트가 사라진다. 랙이 없으면 `NEEDS` 의 바벨 스쿼트 · 오버헤드 프레스 등이 빠진다(벤치프레스는 그대로).
  빠진 기구가 있는 헬스장(`isSmallGym`)만: 칸의 종목을 못 하면 비슷한 움직임 · 있는 기구로 대신하고(`planner.gymSpare`), 있다고 고른 기구는 한 주에 한 번은 넣는다(`useGear`, 같은 움직임끼리 바꾸거나 하루 하나 더함). 입문자에게는 풀업을 대신 넣지 않고, 바벨 스쿼트는 다리 기구가 랙뿐일 때만.
  AI 에게는 가진 기구로 짠 기본 구성을 칸마다 첫 후보로 보내고, 목록(catalog)은 그 후보에서 만든다 — 목록에 없는 id 는 서버가 지운다. 기구 이름은 `gear` 로 같이 보낸다(aiPlan `GEAR_LABEL`).
  낱개 기구 이름과 `norack` 도 서버 프로필에 올린다. 저장 규칙이 예전 것이라 거절되면 예전 이름만 다시 올린다(`authService.putProfileDoc`).
- 장소를 바꾸면 equip 은 새 장소 기본값으로 바꾼다(프로필은 merge 저장이라 undefined 로는 예전 값이 안 지워진다).
- Firestore 규칙 validProfile 에 `equip` 이 있어야 저장된다 — **규칙을 먼저 배포하고** 그 다음 코드 푸시.
- 온보딩 · 다시 계산 경로는 `profileFromAnalysis`(format.ts)가 프로필을 새로 만든다 — 새 프로필 칸을 더하면 여기서도 넘길 것(12/1: equip 을 안 넘겨 기구가 저장 안 됐다).

## 비밀 파일 (Bitwarden)

git 에 없는 비밀 파일은 Bitwarden 금고 폴더 `militarytracker` 에 보안 메모로 둔다(`scripts/bw-sync.mjs`, smiscamp 와 같은 방식).
대상: `.env` · `functions/.secret.local` · `media/r2.env` · `.secrets/`(Play 서비스 계정 JSON · keys.md) · `~/Keys/Militaryfriends_NQG4FMAHP7/`(ASC 인앱 결제 키 .p8).
**계정은 밀리터리프렌즈(`militaryfriends.official@gmail.com`) 금고만.** 스크립트가 전용 CLI 설정 폴더(`~/.config/bw-militaryfriends`)를 써서
smiscamp 계정 로그인과 섞이지 않고, 시작할 때 로그인 이메일이 다르면 멈춘다. 로그인 · 잠금 해제는 스크립트가 직접 묻는다.
```bash
npm run secrets:status   # 비교
npm run secrets:push     # 이 기기 → 금고
npm run secrets:pull     # 금고 → 이 기기
```
**Claude 는 비밀 값을 금고 · 콘솔 입력칸에 직접 넣지 않는다** — 이 스크립트를 사람이 돌린다.

## 앱 식별자

- **iOS 번들 ID · Android 패키지 모두 `com.militaryfriends.militarytracker`** — 스토어 앱(ASC Apple ID 6827046995 · Play Console)에 이미 고정된 이름이라 맞췄다.
  바꾸면 업로드가 거부된다(iOS 는 2026-11-14 첫 스토어 빌드 전에 `com.militarytracker.app` 에서 바꿈).
  `eas submit` 설정은 eas.json(iOS ascAppId, Android 내부 테스트 초안).
  RevenueCat Android 앱 · Play 구독 링크(`billingService.ts`)도 이 패키지를 쓴다.

## 요금제 3단 · 사진으로 기록 · 온보딩 카드 (2026-12-15, 브랜치 claude/tiers — 아직 main 아님)

> **2027-01-03 부터 요금제는 PREMIUM 하나다.** 아래는 그 전의 기록이고, 지금 값은 위 '요금제 · 가격' 과 맨 아래 2027-01-03 절을 본다.

- **무료 · 프리미엄(₩9,900 `mt_pro_monthly`) · 맥스(₩19,900 `mt_max_monthly`)**. 운동 · 체중 기록은 무조건 무료(대표 12/15).
  `sub.tier: 'pro'` = 유료(옛 앱 호환 그대로), 맥스는 `sub.plan: 'max'` 또는 `sub.maxUntil`(테스터 — 12월 코드 · 관리자 지급으로 맥스를 쓰던 사람이 스토어 구독을 시작해도 약속한 날까지. 대기자 · 초대 코드의 무료 기간은 프리미엄이다, 대표 12/25).
  판정 `isMaxSub`(앱 `src/utils/subscription.ts` · 서버 `functions/src/entitlement.ts` 두 벌), 맥스 기능 `MAX_FEATURES = ['photo_meal']`(`requirePro` 가 max 를 본다).
  RevenueCat: entitlement `pro` 는 두 상품 모두, `max` 는 맥스 상품만(서버는 상품 id 로도 맥스를 알아본다). 안드로이드 올리기는 `buyPackage(…, oldProductId)` → `CHARGE_PRORATED_PRICE`, iOS 는 같은 구독 그룹 안에서 스토어가 바꾼다.
  한도(`quota.ts` `maxLimit`): 코치 하루 10 / 맥스 30, 사진 0 / 맥스 10, 원가 상한 5,000 / 맥스 10,000원. 결제 화면(`app/subscribe.tsx`)은 세 칸 표. 스토어에 맥스 상품이 없으면 '준비 중'.
- **사진으로 기록(맥스)** — `app/meal.tsx`(식단 탭 '사진으로 기록') → `aiCoach({ photo })` 갈래(`functions/src/photoMeal.ts`, 새 콜러블 아님). AI(Haiku 5.5 · JSON 스키마)는 음식 이름 · 양만, 숫자는 음식표(`functions/src/foodDb.ts` + `functions/data/foodDb.json.gz` — 식약처 식품영양성분 DB 로 만든 일반 이름 1.2만 개 + 브랜드 메뉴 · 상품 24만 개, 생성기는 mtr `jobs/app_food_db/build_food_db.py`, 12/19) → 식품표(coachMeal `FOODS`) → 둘 다 없을 때만 AI 의 100g 당 어림값(approx). 이름 끝 찾기는 일반 이름 표만, 조각 단위는 AI 단위와 같을 때만(김밥 8조각 ≠ 8줄). 합계는 범위(lo~hi) + '추정' 배지.
  확인 카드에서 양은 앱이 k1 · p1 로 다시 곱하고, 이름을 고치면 `aiCoach({ mealLookup })`(AI 없음 · 한도 없음). 음식이 안 보인 사진은 한도를 돌려준다. **사진은 저장하지 않는다**(서버도). 사진 전송 동의는 따로(`askPhotoConsent`, AI 동의 v2 와 별개).
  기록은 `meals`(stableDocId, 규칙 `validMeal`, 인덱스 userId+createdAt, 계정 삭제가 지움) · 앱 캐시 `appStore.meals` · 식단 탭 '오늘 먹은 것'. 요리표 숫자는 어림값 — 밀프 검수 대상. 사진 고르기는 의견 보내기와 같은 웹뷰 고르기(nativeRev ≥ 3).
- **온보딩 현재 체형 = 카드 3장**(인바디 / 허리 / 줄자 없어요, `draft.bodyWay`). 세 번째는 경고 없이 넘어가고 결과 화면(`/project/compare`)에 내 몸 맞추기 막대가 펼쳐진다(값은 초안 프로필 bodyShape → profileFromAnalysis 가 저장). 엔진은 그대로. '내일 아침 공복에 허리 재기' 로컬 알림(`scheduleWaistReminder`, 다음 날 8시).
- AI 코치 활용법 `app/profile/coach-guide.tsx`(코치 탭 '활용법') — 코치가 읽는 자료(context.ts)를 바꾸면 '코치가 보는 것'도 고친다.
- 배포 순서: **규칙(meals) → 함수 → hosting(개인정보처리방침 사진 항목) → 코드 푸시**. 스토어 맥스 상품 · RevenueCat 설정은 대표가.

## 필라이즈 벤치마크 반영 (2026-12-16, 브랜치 claude/growth — claude/tiers 위, 아직 main 아님)

**12/16 밤 결정: 내일(12/17) 지인 배포는 승인된 1.1.2 그대로 — 추가 심사 없음, 소셜 로그인은 다음 빌드.** 그래서 코드 푸시용 브랜치 `claude/ota-1.1.2` = claude/growth 에서 app.json 만 main 것(1.1.2 · nativeRev 4)으로 되돌린 것.
1.1.2 앱에서는 nativeRev 5 기능(구글 · 애플 버튼, 건강 앱 새 권한, 별점 창)이 저절로 숨고 나머지(슬라이드 · 채팅 온보딩 · 가이드 · 연간 토글 · 말투 · 별명 검색)가 돈다.
**12/18 바뀜: 1.1.3 = 지인 테스트 빌드(main 과 같은 설정 · nativeRev 4, expo-audio 들어감 → 인트로 소리가 난다)** — 1.1.2 는 심사 승인 · 출시 대기라 새 빌드를 못 올려서 버전만 올렸다(브랜치 `claude/build-1.1.3`). TestFlight · Play 내부 테스트(eas.json submit `testers` = 내부 테스트 바로 배포). 1.1.3 앱에 보낼 코드 푸시는 이 브랜치에서(main 을 합친 뒤) 돈다 — main 은 1/1 출시 1.1.2 용으로 그대로.
소셜 로그인 빌드(claude/growth 의 app.json · nativeRev 5 · 소셜 플러그인 · 새 권한)는 콘솔 준비가 끝나면 **1.1.4** 로 낸다.

기획 · 결정: claude.ai 프로젝트 `claude/militarytracker-pillyze-benchmark.md`(대표 OK). **app.json 1.1.3 · nativeRev 5** — 새 네이티브 모듈은 `NATIVE_REV_SOCIAL`(5) 일 때만 불러온다.
- **로그아웃 첫 화면 = 기능 슬라이드 `app/welcome.tsx`**(인트로는 처음 한 번 그대로). **인트로에서 넘어오면(?from=intro) 1장은 인트로가 끝난 장면을 그대로 잇는다**(12/17 대표 '그 사람 그대로') — 고른 몸 사진을 같은 자리 · 같은 크기로 뒤에 깔고(`src/components/intro/endScene.tsx` 한 벌을 둘이 같이 씀) 글자 · 버튼만 올라온 뒤 사진이 발 기준으로 10% 물러난다(제목이 '2027' 숫자와 안 겹치게). 인트로는 더 이상 검게 덮고 넘어가지 않는다. 폰 폭(≤520)만, 그 밖은 3D. 6장(1장은 실제 3D, 숫자는 '예시'), 4초 자동 넘김, 아래 고정: 소셜 버튼 · 이메일로 시작하기 · 로그인 · 둘러보기. 라우팅 가드 · 로그아웃 · 계정 삭제가 `/welcome` 으로 보낸다.
- **이메일 가입의 비밀번호 규칙(12/29 대표)** `src/utils/password.ts`: 영문 · 숫자 · 특수문자 8자 이상, 이어지는 숫자(123) · 같은 글자 세 번 · 이메일 아이디 · 닉네임 · 흔한 낱말은 막는다. 까닭은 팝업이 아니라 칸 아래 빨간 작은 글씨(`AuthField` 의 `note`). **새 가입에만** 쓰고 로그인은 막지 않는다. 비밀번호 재설정은 Firebase 화면이라 이 규칙이 안 닿는다.
- **구글 · 애플 로그인** `src/services/socialAuth.ts` · 버튼 `src/components/auth/SocialButtons.tsx`(welcome · 로그인 · 가입, 소셜 전 약관 동의 시트 — 기기에 한 번). 값은 `src/config/social.ts` — **비어 있으면 버튼이 숨는다**. 사람이 할 일(같은 파일 머리말): Firebase Auth 에서 Google · Apple 사용 설정, Google Cloud 에 iOS · Android OAuth 클라이언트, **app.json google-signin `iosUrlScheme` 을 진짜 역방향 클라이언트 ID 로(빌드 전)**, Apple 'OAuth 코드 흐름 구성'(계정 삭제 때 토큰 끊기 `revokeApple`, 애플 5.1.1(v)). 웹은 구글 팝업만(`googleOnWeb`).
- **채팅 온보딩** `OnboardFlow.tsx` — (건강 앱 연결) → 기본 정보 한 장(StepBasic) → 지금 몸 → 경력 → 장소 → 기구 → 일수 → 식사 → 부위 → (처음 가입만) 코치 말투. 각 질문의 입력은 예전 Step* 그대로, `ChatMode` 로 머리글만 숨긴다. 코치 말은 미리 쓴 문장(AI 0회). 이어 하기는 `onboardSave.key`(질문 이름).
- **건강 앱** `profile()`(체중 · 1.1.3 권한부터 키 · 체지방 · 생일 · 성별) · `days()`(30일 평균 걸음 · 어젯밤 잠). 온보딩이 미리 채우고 사용자가 확인. 1.1.3 새 권한: iOS 키 · 체지방 · 안정 심박 · 수면 · 생일 · 성별 · 운동 읽기, Android READ_HEIGHT · BODY_FAT · SLEEP · EXERCISE · RESTING_HEART_RATE(**Play Console Health Connect 데이터 유형 추가 신청**).
- **화면 둘러보기**(12/25, 첫 진입 가이드 3단계를 대체) — `src/components/AppTour.tsx`(탭 레이아웃 안의 View, **Modal 로 바꾸지 말 것**: 설정 위에 그려진다) · 단계와 글 `src/utils/tour.ts` · 자리와 본 것 `src/stores/guideStore.ts`. 오늘 → 운동 → 코치 → 식단 → 내 몸(2) → 오늘 일곱 단계, 저절로 넘어간다. 글은 '그 상태에서만 그려지는 자리'로 고른다(플랜 없음 · 코치 잠김 · 몸 계산 전). 새 자리는 화면에서 `const guideSpot = useGuideSpots()` 뒤 `<View ref={guideSpot('id')} collapsable={false}>`(탭 화면이 두 벌 쌓여도 보이는 벌에서만 돈다), 저절로 뜨는 Modal 을 새로 만들면 `usePopup(visible)`(`src/stores/popupStore.ts` — 떠 있는 동안 둘러보기가 멈춘다), 글이 따옴표로 부르는 버튼 이름은 화면 글자 그대로(`tour1225.test.ts` 가 지킨다). 다시 보기는 설정 › 화면 '화면 사용법 다시 보기' = `startTour()` 뒤 '오늘' 탭으로. 건너뛴 사람에게는 다음 날부터 코치 · 내 몸 · 첫 운동 한 줄 팁(`src/components/ScreenTip.tsx`). **2D 코치**(12/25 대표 "응 ㄱㄱ 넣어보자"): 첫인사 · 코치 소개 · 마지막 세 단계에만 말풍선 위에 선다(`TourView.coach`, 자리 · 움직임 `src/utils/tourCoach.ts`, 그림 `assets/tour/`). 다른 단계는 밝힌 곳이 말풍선 바로 위라 가리므로 붙이지 않는다. 한 번 움직이고 멈춘다(튀지 않게), 글은 더하지 않는다. 결제 화면에는 쓰지 않는다.
- **연간 결제**(1/3 대표): PREMIUM 연 59,900원(`mt_pro_yearly`, 월 4,992원꼴). `YEARLY_ON_SALE` 에 들어 있고, 스토어(App Store 같은 구독 그룹 2단계 · Play)와 RevenueCat offering `yearly` 에 올라가면 구독 화면 표 위에 [연간 · 월간]이 저절로 나온다. 올라가기 전에는 월간만 보인다. PREMIUM 을 쓰는 사람도 주기를 바꿀 수 있다(`planPick` 의 `turn`, 다음 결제일부터). 무엇을 보이고 살지는 `src/utils/planPick.ts` 가 정하고 화면은 그리기만 한다(`planPick1225.test.ts`). 월 · 하루 환산은 `src/utils/pricing.ts`(내림, 원화일 때만).
- **요금제 갈아타기**(12/25 대표): 맥스로 올리면 바로, 월간 ↔ 연간(맥스를 쓰는 사람도 구독 화면에서 바꾼다)과 맥스에서 내리기는 낸 기간을 다 쓰고 다음 결제일부터. 판정은 `entitlements.ts` 의 `switchKind` · `playChangeMode`(구글이 돈을 계산하는 방식).
  App Store 구독 그룹에서 **맥스 상품은 모두 1단계, 프리미엄 상품(대기자용 둘까지)은 모두 2단계**여야 이대로 된다. 무료 기간 중에 맥스로 올리면 남은 무료가 없어진다고 한 번 묻는다.
  맥스 → 프리미엄은 앱에서 팔지 않고 길만 알려 준다(아이폰은 App Store 구독 화면, 안드로이드는 해지하고 끝난 뒤). 시험 `planSwitch1225`.
- **코치 말투** 기기 저장 `src/stores/coachTone.ts` → aiCoach `tone`. 서버 `functions/src/coach/tone.ts`: 가변부 `<tone>`(기본 말투면 없음), 서버가 붙이는 문장은 반말이면 `casualKo`(새 존댓말 문장을 더하면 `node scripts/coach-eval/tone-check.cjs`). 안전 안내는 늘 존댓말. 프로필이 아니라 기기 — 규칙 배포 없이 열린다.
- 종목 별명 검색 `src/data/exerciseAlias.ts` · 운동 3번 뒤 '밀프 어때요?'(`src/services/rating.ts`, expo-store-review, 1.1.3부터).
- 배포: 함수(맥스 판정 · 말투) → 코드 푸시. 규칙 변경 없음. 맥에서 **`npm install`**(새 패키지 4개) 뒤 빌드.

## 구독 · 결제 · 대기자 (2026-10-26)

- **요금**: 프리미엄 월 ₩9,900 하나(`mt_pro_monthly`). 앱에 스토어 결제가 열리면 **스토어 무료 체험**(상품의 도입 혜택, 카드 등록 후
  자동 결제 — 버튼 "프리미엄 14일 무료로 시작하기", 스토어 도입 혜택을 2주로. 12/25 대표, 전에는 7일. **프리미엄 월간 · 연간에만, 맥스에는 없다** — 글로 적을 때 '프리미엄'을 꼭 붙인다)을 쓰고, 카드 없는 서버 체험(`TRIAL_DAYS` 앱 · 서버 두 곳)은 결제가 없는 곳(웹 · 키 전)에만.
  구독 관리 · 해지는 MY 탭 · 구독 화면에서 스토어 구독 화면으로 보낸다(`manageSubscriptionUrl`).
- **스토어 결제 = RevenueCat** (`react-native-purchases`, 1.0.0 빌드부터 네이티브에 포함). 앱 `src/services/storeIap.native.ts`
  (웹은 `storeIap.ts` 빈 자리), 공개 SDK 키는 `src/config/revenuecat.ts` — **비어 있으면 가격표 · 구매 · 복원이 숨는다**.
  키를 넣고 코드 푸시하면 열린다. 구매 · 복원 뒤 앱이 `subApplyReceipt` 를 부르면 서버가 RevenueCat REST 에 uid 로 직접 물어
  `sub` 를 쓴다(`functions/src/revenuecat.ts`, 앱이 보낸 값은 안 믿음). 비밀 키는 Firestore `serverConfig/revenuecat { secretKey }`
  (Secret Manager 를 쓰면 키가 없을 때 배포 전체가 실패해서). 기간이 지난 스토어 구독은 `subStatus` 가 RevenueCat 에 다시 물어 갱신.
  RevenueCat 대시보드: entitlement `pro`, offering `default` 에 월간 패키지(상품 `mt_pro_monthly`).
- **대기자 명단**(Tally 폼: 이름 · 이메일 · 휴대폰) — `functions/src/waitlist.ts`. 명단은 `waitlist/{sha256}` 해시만.
  관리자 탭 › 대기자 명단 등록(CSV 붙여넣기, 기준일 이전 90일 · 이후 30일) → `subGrant({ waitlist })`.
  최종 명단은 2027-01-01 0시 13분에 넣었다(1,752명 · 3개월 82 · 1개월 1,670). 등록 화면의 '명단 n개'는 사람이 아니라 이메일 · 번호 항목 수다.
- **관리자 탭**(2027-01-01 개편) — 숫자(오늘 가입 · 7일 · 구독, `src/services/adminHome.ts` 는 문서를 받지 않고 count 만) → 회원 → 앱 배포 → 시험 → 급할 때만(코드푸시 모두 적용).
  회원은 '회원 현황'(`app/profile/members.tsx`) 한 화면에서 본다(아래). 거르기는 `LineTabs`(밑줄), 둘 · 셋 고르기는 `Segmented` — 관리자 화면에 알약 칩을 다시 만들지 않는다(시험 adminHome0101).
  웹에서는 명단 CSV 를 파일로 고른다(`src/utils/csvFile.web.ts`, CP949 도 읽음). 구글 · 애플 로그인 시험 줄은 둘 다 켜져 있는 동안 숨는다.
- **회원 현황**(2027-01-01 밤 대표 "통합적으로") — 대기자 현황 + 회원 찾기를 합쳤다. `app/profile/members.tsx`(나누기 `src/utils/memberTrack.ts`) → `subGrant({ memberTrack: true, find? })` → `waitlist.ts` `memberTrack` · 계산 `memberTrackPure.ts`(대기자 부분은 `waitlistTrackPure.ts` 그대로).
  한 사람은 한 곳에만 센다: 대기자(m3 · m1) → 10만 코드로 시작(event) → 초대 코드(code) → 일반 가입(open). 쓰던 기간에 1개월을 더한 사람은 원래 자리에 두고 `event` 표시만 단다 — '10만 코드' 탭만 다른 탭과 겹친다.
  아이폰에서 애플 공식 코드로 시작한 사람은 `promoRedemptions` 기록이 없어 `sub.bonusDays · bonusFrom` 으로 안다. 대기자가 아닌데 결제 등록도 이용권도 없으면 '결제 등록 전'.
  목록은 5,000명까지(최근에 움직인 사람부터), 수는 모두 센다. 잘리면 [전체 회원에서 찾기]가 `find` 로 다시 묻는다. 열 때 12시간 넘게 안 물어본 스토어 구독을 40명까지 RevenueCat 에 다시 묻는다. 명단이 해시라 가입 전인 신청자는 수로만 보인다.
  `subGrant({ waitlistTrack })` 는 옛 앱 때문에 남겨 두었다. **함수 배포가 화면보다 먼저.**
  **12/13: 관리자가 앱에서 실시간으로** — 같은 화면 맨 위 '혜택 기간'(신청일 기준 · 모두 3개월 · 모두 1개월, `serverConfig/waitlist.mode`, `subGrant({ waitlistMode })`)과 '한 명 추가'.
  방식을 바꾸면 '무료 받기' 전인 확인된 계정(`sub.waitlist` eligible)의 `waitlistDays` 를 서버가 바로 고쳐 쓴다(앱이 users 문서를 구독해 화면 · 결제창이 바로 바뀜). 무료 기간을 시작한 사람(claimed)은 못 바꾼다.
  **한 신청자는 한 계정만**(12/29 대표) — 이메일이나 번호가 하나라도 겹치는 신청은 모두 한 사람으로 묶고(`waitlistPure.ts` `sameApplicant`, 항목의 `rows`), 무료를 시작한 뒤 탈퇴한 신청은 `spent` 로 남긴다. `rows` 는 명단을 넣을 때 쌓이니, 서버를 올린 뒤 명단을 한 번 더 넣어야 예전 명단에도 적용된다.
  로그인한 이메일이 명단에 있으면 접속 때 `subStatus({ claim: true, v: OFFER_V })` 로 자동 확인(`sub.waitlist` eligible · none). **인증 메일을 눌렀는지는 보지 않는다**(2027-01-01 출시 첫날, 인증 메일을 안 누른 대기자 64명이 멈춰 있었다). 이메일은 토큰 · Auth 의 것만 쓴다(users 문서의 email 은 본인이 고칠 수 있다). 회원 현황을 열면 `confirmWaiting` 이 아직 안 물은 사람을 서버에서 대신 확인한다.
  `v` 를 안 보내는 옛 앱(1.1.4 빌드 속 코드)은 이 무료를 '맥스'라고 말해서 하루까지 미룬다(12/26, `offerPure.ts` `holdOffer`). 대기자에게 주는 것이 또 바뀌면 앱 · 서버의 `OFFER_V` 를 같이 올린다.
  **대기자에게 코드를 주지 않는다**(12/25 대표) — 이메일 · 번호가 명단과 맞으면 결제창을 연다. iOS 는 전용 상품 `mt_pro_monthly_wait3m` · `_wait1m`(`WAITLIST_IOS`, 도입 혜택 무료 3개월 · 1개월), Android 는 개발자 지정 혜택(태그). 애플 오퍼 코드 창고(`offerCodes`)는 지웠다.
- **내 기록**(2027-01-01 대표 "운동 · 식단 기록을 한눈에, 깔끔하게") — `app/history/index.tsx` 달력 하나. 처음은 최근 5주, 화살표로 달마다. 흰 동그라미 = 운동한 날, 빨간 점 = 식단을 적은 날, 날짜를 누르면 그날 기록. 계산 `src/utils/dayBook.ts`, 조각 `src/components/history/`.
- **내 루틴 점검**(2027-01-01 회원 의견) — 운동 탭에는 결론 한 줄, 안(`app/routine/check.tsx`)에 부위별 주간 세트 · 밀기와 당기기 · 하루 시간. 계산 · 기준 · 결론 글은 전부 `src/utils/planCheck.ts`(AI 없음, 근거는 `src/data/sources.ts`). 점검과 '직접 고르기'는 누구나, 추천 종목은 `routine_reco`, 코치에게 묻기는 `ai_coach`. 아픈 곳이 있으면 더 하라고 하지 않는다. 기준을 바꾸면 앱이 짜 준 주 3일 이상 루틴에 '적다 · 많다'가 나오지 않는지 `planCheck0101.test.ts` 가 본다. 내 기구로 못 하는 부위는 적다고 하지 않고 기구가 필요하다고 말한다(`reachOf`). 집 주 4일은 1/1 에 상체 · 하체 두 번으로 바꿨다: 당기는 기구가 하나도 없는 사람만 셋째 날이 홈 푸시다(`planner.splitFor`).
- **하던 유산소**(2027-01-01 대표 "30분 25분에 끊겨 있네") — 유산소 타이머는 스토어의 `session` 에 없다. 그래서 유산소 화면에 있는 동안은 `otaDefer.ts` 가 주소로 코드푸시 다시 켜기를 미루고, 그래도 앱이 꺼졌으면 오늘 탭 `CardioBack` 이 이어 준다. 적어 두는 모양은 `src/utils/cardioHold.ts`.
- **루틴 직접 만들기**(2027-01-01) — `app/routine/new.tsx` · `src/utils/ownRoutine.ts`. 규칙이 planSrc 로 AI · LOCAL · PRESET 만 받아서 LOCAL 로 저장하고, 직접 만든 표시는 `planReason`(`OWN_REASON`, `isOwn`)에 둔다. 쓰던 것은 기기에만(`mt-own-routine:{uid}`).
  기기에 없는 앞 달은 서버에서 읽는다(운동 `getWorkoutLogsBefore`, 식단 `getMealsBetween`). 식단은 여기서 고치지 않고 `/tabs/diet?d=날짜` 로 보낸다(30일 안). 내 몸 탭의 숫자 타일 여섯 개와 부위별 막대는 이 화면 맨 아래 '이번 주 부위별 세트'로 옮겨 접어 두었다. 내 몸 탭에 숫자를 다시 늘어놓지 않는다.
- **하루 목표 칼로리 직접 정하기**(2027-01-01 의견, 무료) — 화면 `app/kcal.tsx`(식단 탭 카드 '목표 칼로리 직접 정하기' · 내 정보). 규칙은 `src/utils/ownKcal.ts`(서버 복사본 engine/ownKcal.ts).
  저장 `profile.ownKcal { n, at }` — `at`('방식:단계')이 지금 계획과 다르면 쓰지 않고 앱 계산으로 돌아간다. 아래로는 기초대사량 · 남 1,500/여 1,200 · 주 1% 감량에서 막고,
  만 18세 미만 · 저체중은 앱 계산보다 적게 못 정한다. 하루 칼로리를 쓰는 곳은 언제나 `calcBodyStats().kcal`(직접 정한 값이 들어 있다), 앱 계산은 `kcalSet.auto`. 칸을 더했으니 **firestore.rules 를 앱보다 먼저 배포**한다.
- **운동하다 아픈 까닭을 물으면**(2027-01-01 의견) — `src/utils/formPain.ts`(앱 · 서버 같은 파일). 종목 + 부위를 같이 말했고 다친 신호가 없으면 AI 없이 확인할 자세 셋 + 그 종목만 바꾸기로 답한다.
  아픈 곳으로 기억하지 않고 [어깨 피해서] 버튼도 없다. 붓기 · 저림 · 며칠째 · 병 이름이 있으면 예전 부상 안내. 바꿀 종목은 그 부위 부담이 2(joints.ts)인 것을 권하지 않는다(시험이 본다). "안 빼도 돼요" 는 `intent.ts` KEEP_PART.
- **인스타 10만 이벤트 코드**(2027-01-01 대표) — 공개 코드 하나(`MF100K`). 새로 온 사람은 1개월 무료로 시작, 1개월 대기자 · 14일 무료 · PREMIUM 이용자는 1개월 더. 3개월 무료를 받은 사람 · MAX 는 대상이 아니다. 위의 '대기자에게 코드를 주지 않는다'(명단 확인용)와는 다른 것이다.
  누구에게 무엇을: `functions/src/eventPure.ts` `eventFor`, 처리: `subscription.ts` `redeemEvent`(코드 문서에 `event: true`). 더 받을 것은 `sub.bonusDays`, 더한 뒤에는 그때의 끝나는 날을 `sub.bonusFrom`. **sub 를 새로 쓰는 곳은 `keepOf(cur)` 로 이 칸들을 지킨다.**
  구글은 서버가 결제일을 미루고(`eventBonus.ts`), 아이폰은 앱이 프로모션 혜택 `event_1m` · `event_1m_wait`(0원 1개월, 상품마다 이름이 다르다) 확인 창을 연다. 애플은 그 1개월이 시작될 때까지 옛 날짜를 주므로 `storePure.ts` 가 한 달을 더해 보인다. **시작 전에 취소하면 1개월도 없어진다** → 해지 화면의 날짜는 `cancelEndsAt(sub)`.
  아이폰 앱에는 우리 코드 칸을 두지 않는다(애플 3.1.1) — 구독 화면의 [이벤트 코드 입력]이 애플의 입력 창을 연다(App Store Connect 공식 코드 `MF100K`, `billingService.openAppleCode`). 이미 쓰는 사람 · 1개월 대기자는 치지 않고 [1개월 더 받기](`eventBonus.ts` `iosEvent`). 링크 `/app?code=`(`app/app.tsx`)가 앱을 열며 넘기고, 로그인 전이면 `services/codeWait.ts` 가 들고 있다가 구독 화면에서 한 번 넣는다.
  번호로 확인하기는 **앱에서도 된다**(12/25, `src/components/WaitlistPhone.tsx` 팝업 — 로그인한 이메일이 명단에 없을 때).
  번호로는 무료 자격만 확인하고 무료 기간은 스토어 결제창에서 시작된다 — 앱 안에서 바로 구독을 여는 **코드** 칸은 여전히 두지 않는다(Apple 3.1.1).
  명단에 없는 계정은 홈에 '사전 신청하셨나요?'가 뜨고, 그 창에서 번호로 확인한다. 못 물은 사람은 앱으로 돌아올 때 다시 묻는다(`session.ts` `recheckVerified`).
- 새 콜러블을 만들지 않고 기존 콜러블에 붙였다(새 콜러블은 공개 호출 설정을 콘솔에서 따로 켜야 해서).
- **초대 코드도 결제 수단 등록 뒤**(12/25 대표 결정) — 한국 시각 2027-01-01 0시부터 서버 시계로(`functions/src/offerPure.ts` `codeNeedsCard`, 앱 사본 `src/utils/waitlistOffer.ts`).
  `subRedeemPromo` 는 이용권 대신 `waitlist: 'eligible'` · `waitlistDays`(90 · 30) · `waitlistFrom: 'code'` 만 적고, 그다음은 대기자와 같은 길. 화면 글은 `byInviteCode(sub)` 로 가른다. 무료는 계정마다 한 번(`codeBlock`).
- **구독 판정**(12/25) — `functions/src/subPure.ts` ↔ 앱 `src/utils/subscription.ts`(두 벌, `subFlow1225.test.ts` 가 같은지 본다), 스토어 상태 → `sub` 는 `functions/src/storePure.ts` `nextStoreSub` 하나.
  자동 갱신 중인 스토어 구독은 만료일 뒤 3일까지 열어 두고(`RENEW_LEEWAY_MS`), 서버(`requirePro` · `subStatus`)가 `storeCheckDue` 때(살아 있으면 12시간, 지났거나 끝났으면 10분) RevenueCat 에 스스로 묻는다. 앱은 켤 때 · 돌아올 때 `session.ts` `recheckSub`.
  기기의 구매를 올리는 `syncStorePurchases`(RevenueCat `syncPurchases`)는 **구매 복원과 같다** — 스토어 구독이 지금 로그인한 계정으로 옮겨진다. 그래서 결제창을 연 계정에만 부른다(`storeWait.ts` `storeAsk`).
  **RevenueCat 이 답하지 않은 날에는 만료로 적지 않는다.** `sub` 는 통째로 바꿔 쓴다(`REPLACE_SUB`) — 지킬 칸(`waitlist*` · `maxUntil`)을 새 값에 다 담을 것.
- **이미 다른 계정이 받은 사전 신청**(2027-01-01) — `subStatus` 는 오류(409) 대신 보통 답에 `waitlistBlock: 'other' | 'spent'` 를 얹는다. 앱은 `src/stores/waitBlock.ts` 에 두고 홈(`WaitlistNote`)과 번호 창이 까닭을 말한다. 어느 계정인지는 서버도 앱도 말하지 않는다. `sub.waitlist` 에는 적지 않아 그 계정이 비우면 다음에 저절로 확인된다.
- **구독 안내 창**(12/26 대표) — 무료로 쓰는 사람이 막힌 순간 넷에만 뜬다: 같은 부위 자세를 네 개째 보고 목록으로 돌아옴 · 같은 종목을 7일 안에 세 번째 봄 ·
  최고 기록을 세운 운동을 마침 · 저녁까지 적었는데 단백질이 20g 이상 모자람. 규칙은 `src/utils/subNudge.ts`(시험 `subNudge1226.test.ts`), 저장 · 상태는
  `src/services/subNudge.ts`, 창은 `src/components/SubNudge.tsx`(뿌리에 얹는 View, **Modal 로 바꾸지 말 것**). 7일에 한 번, 세 번 닫으면 30일을 쉰다.
  대기자 명단을 아직 확인하지 못한 계정에는 안 뜬다. 홈의 '사전 신청하셨나요?'를 닫으면 신청하지 않은 것으로 보고 뜬다.
  **끄기**: RevenueCat › Offerings › `default` › Metadata 에 `{ "sub_nudge": false }`. `appConfig/main` 에 칸을 더하면 규칙이 막아 관리자 화면의 저장이 깨진다.
  탭 위에 뜨는 Modal 을 새로 만들면 `usePopup(visible)` 한 줄을 넣는다(안 넣으면 이 창이 그 밑에 깔린다).

## AI 원가 (2026-10-26)

- 모델(12/14): 코치 **Haiku 5.5**(low · thinking 끔 · JSON 스키마), 플랜 · 식단 · 리포트는 **Haiku 4.5 먼저 → 형식이 틀리면 Sonnet 5.5 로 한 번 더**(`planCall`).
  Sonnet 4.5 는 2026-11-30 은퇴(404) — 모델 은퇴일은 platform.claude.com/docs/en/about-claude/model-deprecations 에서 확인. Sonnet · Opus 5.x 의 thinking 끄기는 `between_tools`(callAnthropic 이 자동으로), Haiku 5.5 는 `disabled`.
  **12/14 Anthropic 키 교체**: 옛 키가 폐기돼 AI 전부 401 이었다. 비밀값을 새로 넣은 뒤엔 함수 소스가 바뀌어야 재배포가 새 버전에 묶인다. 맥의 Node 26 에서 firebase CLI 가 죽으면 `npx -y node@22 /opt/homebrew/lib/node_modules/firebase-tools/lib/bin/firebase.js …`.
  숫자는 엔진이 정하고 AI 는 구성 · 문장만 고르므로 Haiku 로 충분하다는 판단 — 품질이 떨어지면 여기부터 본다.
- 시스템 프롬프트는 `cache_control` 로 캐시(최소 길이 미만이면 API 가 무시). 코치가 보내는 대화는 폰에 남은 것 통째로(100개), 서버가 최근 8번 + 같은 이야기만 골라 읽는다(`coach/talk.ts`, 1/3).
- 한도(`quota.ts`): 코치 하루 30 · 사진 10(1/3 부터 PREMIUM) · 플랜 하루 2 · 식단 하루 3 · 리포트 월 2. 호출마다 원가(원)를 `aiCost/{uid}`
  `{ 'YYYY-MM': 원 }` 에 더하고(가격표 `PRICE` · 환율 1,400 대략값), 이번 달 5,000원을 넘으면 코치가 하루 3회로 줄어든다.

## AI 코치 구조 (2026-11-11, 기획안 1단계 — 판단은 코드, 말은 AI)

한 턴의 길(`functions/src/coach/`): `intent.ts` 규칙 의도 분류(`routeTurn` — 응급 · 부상은 AI 없이 `SAFETY_REPLY`, 한도도 안 씀)
→ `context.ts` 서버가 users · plans · workoutLogs · weights · bodyProjects · checkins 를 직접 읽음 → `signals.ts` 현황 · 신호 계산
→ `signals.pickFocus` 이번 답에서 꺼낼 것 고르기 → `prompt.ts` 고정부(`systemFor`) + 가변부(`buildTurn`) → Haiku 4.5
→ `answer.ts` 읽기 · 검증(`validate.ts`) · 다시 쓰기 · 문장 삭제 · 마무리.

- **12/15 점검 · 보강 — 코치가 보는 것**(`claude/coach-context`): 서버가 직접 읽는다 — 프로필(가진 기구 `equip` · 신경 쓰이는 부위 `focus` 포함) · 플랜 · 운동 40회(세트별 `detail`) · 체중 60(건강 앱 것 제외) · 프로젝트 · 체크인 4 · 마지막 내 몸 계산 · 코치 메모.
  · 몸 구성(`coach/body.ts`, status `body`): 지금 체지방률(엔진 추정 — 앱 내 몸 카드와 같은 계산) · 인바디 두 번의 변화와 판정(골격근 1kg 미만이면 "측정 조건에 따라 달라질 수 있는 정도") · 허리 · 서버가 판정한 마지막 체크인. 진행 질문과 인바디 · 근육량 · 체지방을 묻는 말(`BODY_Q`)에만. 그런 질문엔 정체 · 체크인을 답의 중심으로 끌어오지 않는다(빠른 감량만 예외).
  · 종목 추이(`liftTrends`, status `trend`): 종목마다 최근 3번 세트별 기록 + 목표 반복(서버 종목표 `catalog.ts EX_META` — `npm run coach:catalog` 가 만든다) + 판정(올릴 때 · 반복을 채우는 중 · 정체 · 줄고 있음). 질문에 나온 종목만, 없으면 무게 · 기록 · 루틴을 물을 때만 최근 3종목. 자세 질문 · 기록 없는 종목을 물으면 안 준다. 근력 줄(`strength`)은 한 달 흐름(최근 2주 vs 3~6주 전).
  · 무게 올리는 기준(`know.ts`, 밀프 검수 대상 초안): 모든 세트가 목표 상한 → 가장 작은 단위로 한 단계, 정체면 무게 그대로 통제 · 휴식, 두 번 더 그대로면 한 단계 내려 다시.
  · **코치 메모**(`coach/memory.ts`, `coachMemory/{uid}` `{ notes: [{ t, at }] }`): 모델이 답과 함께 `remember`(회원이 이번에 처음 말한 오래가는 사실 0~2) · `forget`(번호)을 낸다 — 추가 호출 없음. 부상 고정 안내(AI 없음)는 서버가 부위를 적는다(`injuryNote`). 되풀이 · 프로필에 있는 말 · 지웠다 다시 적기 · 말투 요구는 서버가 버린다. 기한 없음(대표 12/14 "더 오래 남겨도 됨"), 40줄 · 프롬프트엔 최근 20줄. 메모에 아픈 곳이 있으면 운동 답에 `<injury>`, 못 먹는 음식은 식단 카드에서 거른다(`memoryFoods`). 앱: 코치 › '기억' · 답 아래 '기억함' · 설정 › AI 데이터 › 코치가 기억하는 것(보기 · 지우기, 규칙상 부분집합만). 계정 삭제가 지운다.
  · AI 동의 문구 v2(인바디 · 허리 · 종목별 기록 · 기구 · 코치 메모) — 동의 키가 `mt-ai-consent-v2` 라 모두 한 번 다시 묻는다. 개인정보처리방침 1.5(공고 12/15, 시행 12/22).
  · 의도 분류 고침: "수술" → 술(식단), "아침에 축구" → 식단, "우유 마시면 배가 아파요" → 부상 안내로 가던 것.
  · 평가(12/15, Haiku 5.5 low · 심사 Sonnet 5.5): 기존 154문항 21.04 → **21.16**, 코드 검사 90.3% → 90.9%. 새 문항 22개(인바디 · 근손실 · 종목 추이 · 기구 · 메모 — 가상 회원 P12 · P13, `cases.json` k01~k22) 19.7. 키 없는 검사 `node scripts/coach-eval/memory-check.cjs`.
- **12/25 식단 기록 보기**(`coach/diet.ts` 순수 함수, status `diet_today` · `diet_week` · `sodium`, 신호 `under_kcal` · `over_kcal` · `low_protein` · 성과 `diet_ok`): "단백질이 하루 목표의 평균 65% — 모자람" 처럼 판정까지 코드가 쓴다.
  · **두 개의 문**: 때(`coach/dietGate.ts`: 방침 1.6 시행일 2027-01-01 0시 KST 부터 저절로 켜짐. Firestore `serverConfig/coachDiet { enabled: false }` 는 끄는 스위치, true 여도 그 전에는 안 켜짐, 5분 캐시) + 회원 동의(`src/services/coachDiet.ts`, 코치 탭 카드 '코치가 식단 기록도 볼까요?' · 설정 '코치가 식단 기록 보기'). 앱은 `diet: true | false | 'ask'` 를 보내고, 서버가 물을 때라고 판단하면 답에 `dietAsk` 를 싣는다. 거절해도 코치는 예전처럼 답한다.
  · **시행일보다 먼저 켜지 않는다** — 12월 31일까지 적용되는 방침 1.5 는 먹은 것 기록을 보내지 않는다고 적었다.
  · 외부 AI 로 나가는 것은 합계 · 평균 · % 문장뿐, 음식 이름은 `context.ts mealOf` 가 버린다. 항목을 늘리면 방침 3절 · 동의 카드 · 설정 줄 · 활용법(`coach-guide.tsx`)을 같이 고친다.
  · **덜 적은 날을 '적게 먹은 날'로 읽지 않는다** — `fullDay`(세 끼, 또는 두 끼 + 목표 70% 이상)인 날만 세고, 3일이 안 되면 판정하지 않는다.
  · 지침은 **켠 회원의 필요한 턴에만** 고정부 끝에 붙는다(`prompt.ts DIET_LOG`, `seesDietLog`). 켜지 않은 회원의 프롬프트는 예전과 글자 하나까지 같다 — `node scripts/coach-eval/diet-gate-check.cjs`. DIET_LOG 를 바꾸면 `DIET_LOG_VERSION` 을 올린다.
  · 평가 문항 `d01`~`d20`(가상 회원 P14~P18). **실제 모델 평가를 아직 안 했다(12/25, 로컬 키 401) — 저절로 켜지는 1월 1일 전에 반드시** `run-live.cjs --only d01,…,d20 --judge`.
- **(1/3 부터 바뀜 — 맨 아래 2027-01-03 절) 모델에는 이 질문에 필요한 것만 준다.** 보여 준 것은 답에 끌려 나온다(식단 질문에 체중 추세를 주면 묻지 않은 정체 이야기를 한다).
  현황은 질문 종류별 묶음만(`statusFor`), 앱 데이터도 줄 단위로(`sliceData`), 짚을 문제는 코드가 고른 하나.
- **현황에는 판정까지 적는다** — "주 +0.2kg — 적정 속도로 느는 중", "목표 3회까지 2회 남음(남은 요일로 채울 수 있음)", "계획 범위 안".
  숫자만 주면 Haiku 가 "느리다 · 채웠다 · 끊겼다" 를 지어낸다. 새 현황 줄을 더할 때도 판정을 붙일 것.
- **문제를 꺼내는 방식 두 가지**: 답의 중심(`<focus>`, 모델이 씀) — 진행 질문, 회원이 그 문제를 직접 말했을 때(`ASKED`), 의욕 질문의 운동 빠짐.
  끝 문장(mention) — 그 밖의 질문에서는 신호의 `say` 문장을 **서버가** 답 끝에 붙인다(모델에게 "끝에 한 문장만" 을 시키면 원인 분석이 따라붙는다).
  같은 신호 · 성과는 `coachState/{uid}.said` 로 72시간(빠른 감량 20시간) 안에 다시 꺼내지 않는다(진행 질문은 예외). 계정 삭제가 함께 지운다.
- 성과(win: 기록 갱신 · 연속 달성 · 시작 대비 변화)는 진행 · 의욕 질문에서는 모델이 글에, 운동 질문에서는 서버가 cheer 줄로.
- **고정부 = 공통(BASE) + 질문 종류별 묶음(PACK)**, 덩어리마다 캐시 지점. 공통에 규칙 · 앱 사용법 · 인사, 묶음에 가이드 · 예시 ·
  자료(운동 = `catalog.ts` 종목 이름, 식단 = `facts.ts` 식품표). 호출당 약 4,800~9,900토큰(한 덩어리일 때 14,500).
  Haiku 4.5 는 **4,096토큰이 넘어야 캐시**된다 — 공통을 그보다 줄이면 "다른 종류 질문은 공통만 캐시에서 읽기" 가 깨진다.
  고정부에 사용자별 내용을 넣지 말 것.
- **모델별 요청 방식은 `coach/model.ts`**(`coachRequest`, 서버 모델 상수 `MODEL_COACH`). Haiku 5.5 이후는 프리필을 400 으로 거절한다 →
  JSON 스키마(structured outputs) + thinking 끔(켜 두면 생각 토큰이 max_tokens 를 먹어 글 없이 끝난다). 평가: `--model claude-haiku-5-5 [--effort low|medium]`.
  2026-11-13 비교(170문항): Haiku 4.5 23.7/25 · 답 1개 3.8원, Haiku 5.5(low) 23.3/25 · 0.3원 — 5.5 는 식단 · 진행에서 현황을 끌어오는 버릇이 남음.
  2026-12-14 재비교(154문항, 심사 Sonnet 5.5 — 4.5 심사보다 짜다): Haiku 4.5 20.82 · 3.1원, **Haiku 5.5(low) 21.04 · 0.3원**, 코드 검사 둘 다 90% → 5.5 로 바꿈. 평가 스크립트 심사 모델도 Sonnet 5.5.
- **밀프 말투(2026-11-12 가이드)**: 경고는 "회원님, 불편하시겠지만 ○○은 무조건 피하세요."(`know.warnFor` · `warnLine`, 감량 중 탄산 · 야식 · 매일 술은
  서버가 `<allow_warning>` 을 붙이고 모델이 안 쓰면 채움), 응원 줄은 승인 문장 4개 중 서버가 고름(`answer.pickCheer`) —
  "목표까지 얼마 안 남았습니다" 는 프로젝트 75% 이상 + 계획 범위 안일 때만. 운동 철학(통제 가능한 무게 · 썸리스/풀그립)은 `know.ts` FACTS.
- (Haiku 4.5) 답은 `{"next":"` 로 시작시킨다(`PREFILL`, 따옴표까지 — `{"next":` 만 주면 여는 따옴표를 빼먹어 JSON 이 깨진다). 줄 것이 없으면 `""`.
  `stop_sequences` 는 공백만으로 된 값을 못 쓴다.
- 서버가 답에 손대는 것(`answer.ts`): 데이터에 없는 kcal · g · kg · % 숫자 · 금지어면 한 번 다시 쓰게 → 그래도면 그 문장 삭제,
  식단 카드에서 못 먹는 음식 빼기(`dropAllergens`), 끝 문장 · cheer 붙이기, 앱 사용법 답의 next 지우기. 깨진 JSON 은 회원에게 보여 주지 않는다.
- 신호는 칼로리 숫자를 만들지 않는다(숫자는 한 곳에서만) — 정체 · 이탈은 "체크인 때 엔진이 다시 계산" 으로 안내.
- 종목을 더하거나 이름을 바꾸면 `npm run coach:catalog`(→ `catalog.ts`). `facts.ts` 의 음식 숫자는 어림값 — 밀프 검수 대상.

**프롬프트를 바꾸면** `PROMPT_VERSION` 을 올리고 평가를 돌린다(`scripts/coach-eval/`, 가상 회원 18명 × 212문항):
```bash
node scripts/coach-eval/route-check.cjs      # 의도 분류 (키 없이)
node scripts/coach-eval/signals-check.cjs    # 신호 · 검증기 (키 없이, -v 로 현황 문구까지)
node scripts/coach-eval/diet-gate-check.cjs  # 식단 기록 보기를 안 켠 회원의 코치가 그대로인지 (키 없이)
node scripts/coach-eval/dup-check.cjs        # 프롬프트 예시 질문이 평가 문항과 겹치는지 — 겹치면 점수가 부풀려진다
cd functions && npx tsc -p . && cd ..
node scripts/coach-eval/run-live.cjs --tag <이름> --judge   # 실제 모델 답(서버와 같은 answer.runCoach) + 코드 검사 + Sonnet 채점
```
결과는 `scripts/coach-eval/out/<이름>.json`(같은 `--tag` 로 이어 돌린다). 점수보다 **22점 이하 문항을 하나씩 읽는 것**이 일이다 —
심사 모델도 틀린다(같은 프롬프트로 ±0.2). 2026-11-11 기준 g판 23.8/25 · 코드 검사 91% · 답 1개 약 3.6원.
- **Anthropic 키 로컬 사본은 `functions/.secret.local`**(`ANTHROPIC_API_KEY=…` 한 줄, gitignore). 평가 · 에뮬레이터가 읽는다.
  서버 비밀값은 그 파일에서 넣는다: `grep ^ANTHROPIC_API_KEY= functions/.secret.local | cut -d= -f2- | npx firebase-tools functions:secrets:set ANTHROPIC_API_KEY --data-file -` → 함수 재배포.

## 생체 인증 · 앱 안 웹뷰 (2026-12-04, 1.1.1 = nativeRev 3 빌드부터)

- **네이티브 모듈 3개가 새로 들어갔다**: `expo-local-authentication` · `expo-secure-store` · `react-native-webview`. app.json `extra.nativeRev` 3.
  **이 모듈이 든 빌드는 1.1.1 부터**(1.1.0 은 12/4 에 두 스토어 모두 승인 · 출시 대기 상태여서 그대로 두고, 새 기능은 1.1.1 로 심사).
  이 모듈을 쓰는 코드는 **`nativeRev() >= NATIVE_REV_BIO`(`src/utils/nativeBuild.ts`)일 때만 모듈을 불러온다** — 1.1.0 빌드(nativeRev 2)에도
  같은 코드를 코드 푸시로 보내는데, 파일 맨 위에서 `import 'react-native-webview'` 를 하면 켜지다 죽는다. 새 네이티브 모듈을 더할 때도 같은 방식으로.
- **코드 푸시는 버전마다 따로 나간다**(`runtimeVersion` = 앱 버전). main(app.json 1.1.1)에서 `eas update` 를 돌리면 1.1.1 앱만 받는다.
  1.1.0 앱에 보내려면 **`ota/1.1.0` 브랜치**(main 과 같은 코드, app.json 버전만 1.1.0)에서 돌린다: main 에 넣은 커밋을 **골라 넣는다** — `git checkout ota/1.1.0 && git cherry-pick <커밋>` → `eas update --channel production …` → `git checkout main`.
  `git merge main` 은 쓰지 말 것: 빨리 감기로 버전 1.1.1 커밋까지 따라 들어와 1.1.1 앱에 나간다(12/5 실수할 뻔함). 보내기 전에 `grep '"version"' app.json` 이 1.1.0 인지 본다.
  1.1.0 사용자가 다 1.1.1 로 넘어가면 이 브랜치는 버린다.
- **12/14: main = 1.1.2**(건강 연동 빌드). 1.1.1 앱에 보낼 코드 푸시는 **`ota/1.1.1`** 브랜치(main 8bc0b91 시점)에서 같은 방식으로 골라 넣는다. 두 스토어 모두 아직 비공개(iOS 1.1.2 심사 · 수동 출시, Play 관리형 게시).
- **생체 로그인**(`src/services/biometric.ts` · 서버 `functions/src/biometric.ts`): 서버가 만든 비밀값을 생체 확인이 있어야 읽히는 보관함에 두고,
  로그아웃 뒤 그 값으로 커스텀 토큰을 받는다. 서버는 해시만(`biometricDevices`, 계정당 5대). **새 콜러블이 아니라 `subStatus({ bio })`**(공개 호출 설정 문제).
  커스텀 토큰에는 함수 서비스 계정(`…-compute@developer`)의 **서비스 계정 토큰 생성자** 역할이 필요하다(12/4 콘솔에서 자기 자신에게 부여).
  확인: `curl -X POST …/subStatus -d '{"data":{"bio":{"action":"health"}}}'` → `{"ok":true}`.
  얼굴 · 지문을 새로 등록하면 OS 가 보관함 값을 무효로 만든다(다시 켜야 함). 로그아웃해도 등록은 남고, 계정 삭제가 지운다. 비밀값은 로그인 때마다 바꾸지 않는다(바꾸면 생체 창이 두 번 뜬다).
- **앱 잠금**(기본 꺼짐, 기기 안에서만): `src/components/BioGate.native.tsx` — 켤 때(자동 로그인)와 5분 넘게 나갔다 올 때. 방금 직접 로그인했거나 `/routine`(운동 중)이면 안 묻는다.
- 안내는 비밀번호 로그인 직후 한 번(켜기 · 나중에 90일 · 다시 보지 않기), 설정 › 보안에서 언제든. 계정 삭제 전에 생체 확인.
- **앱의 사진으로 내 몸 맞추기 = 웹뷰**: 운영 웹의 `/embed/photo-fit`(로그인 없이 열리고 서버를 읽거나 쓰지 않는다)을 웹뷰로 열어 같은 화면(`PhotoFitFlow`)을 돌린다.
  몸 정보는 주소가 아니라 `window.__MT_PF` 로 넣고, 결과는 메시지로 받아 **앱이** 저장한다(`photoFitHost.ts` — 받은 값은 모양 · 범위를 다시 본다).
  **웹(hosting)을 배포해야 앱의 이 화면도 바뀐다.** `/embed` 아래에는 로그인 없이 보여도 되는 화면만 둔다(라우팅 가드가 통과시킨다).
- 패스키 · 소셜 로그인은 넣지 않았다(패스키는 도메인을 먼저 정해야 한다). 검토: claude.ai 프로젝트 `claude/militarytracker-biometric-plan.md`.

- **유산소 바꾸기**(2027-01-01 회원 의견: 경사가 안 되는 러닝머신) — 유산소 화면의 '다른 유산소로 바꾸기'(`src/components/CardioSwap.tsx`). 고른 것은 `appStore.cardioPick`(기기에만)이고 오늘 탭 · 루틴 목록 · 유산소 화면이 모두 `cardioRec(profile, project, pain, cardioPick)` 로 같이 본다. 아픈 곳이 있는 동안은 `low` 만 고를 수 있고, 나으면 고른 것으로 돌아온다. 평지 걷기 · 자전거는 영상이 없어 아이콘(`hasClip`).
- **유산소 값 · 루틴에 넣기**(2027-01-01 대표) — 기구 값(시간 · 경사 · 시속 · 계단 속도 · 와트)은 `src/data/cardio.ts` 의 `CardioVals`, 글은 `setText` 가 만든다(사전이 아니라 `i18n/patterns.ts`). 고치기 `CardioSteps.tsx`, 바꿔 둔 값 `appStore.cardioVals`(기기에만), 한 값 · 힘들었는지는 기록의 첫 종목 칸 `cardio`(규칙 · 서버 배포 없이 된다).
  요일 루틴에는 `PlanDay.cardio` — **없음 = 손대지 않은 날(감량 회원이면 추천이 들어감) · 목록 = 회원이 정함 · 빈 목록 = 회원이 뺌**. 종목(`ids`)에 섞지 않는다. 화면은 모두 `hooks/useCardio.ts` 를 거친다. 루틴을 통째로 바꾸면 `carryCardio` 가 옮긴다.
  지난 기록에 맞춰 올리고 내리는 것(`utils/cardioFit.ts`)은 감량 중인 PREMIUM(`routine_reco`)만. 규칙으로 셈하니 화면에서 AI 라고 말하지 않는다.
- **코치와 유산소**(2027-01-01 대표) — 서버 `functions/src/coach/cardio.ts` 가 `workoutLogs`(dayIdx −2)에서 현황 줄을 만든다: 지난 세 번의 값 · 시간 · 힘들었는지, '다음' 판정, 이번 주 횟수, 회원이 요일 루틴에 넣고 뺀 것.
  다음 값은 앱과 같은 파일(`src/utils/cardioFit.ts` → `npm run engine:sync` → `functions/src/engine`)이 정한다. 규칙을 바꾸면 복사하고 `aiCoach` 도 배포한다. `cardioFit` 은 `data/cardio` 말고는 import 하지 않는다.
  유산소를 물을 때만 준다(`CARDIO_Q`, 인클라인 벤치는 아니다) · 살 빠지는 이야기에는 이번 주 한 줄만 · 다리 · 허리가 아프다고 했으면 올리라고 하지 않는다(`LEG_SORE`) · 유산소만 한 날은 '오늘 운동을 끝낸 날' 이 아니다.
- **PT 받는 날**(2027-01-01 회원 의견) — 규칙 · 모양은 `src/utils/pt.ts` 한 곳. 요일은 `appStore.ptWeek`(기기에만, 온보딩 장소 질문의 'PT도 받고 있어요' · `app/profile/week.tsx`), 기록은 `app/pt.tsx` → `services/ptSave.ts` → `workoutLogs`(dayIdx −3, 첫 종목 칸 id 'pt' 에 부위 · 세기 · 메모 — 규칙 · 서버 배포 없이 된다).
  '그날 운동했나'는 `totalSets > 0` 이 아니라 `trained(log)` 로 본다(부위만 적은 PT 는 세트가 0). 이번 주 목표는 `weekGoalOf(루틴 날 수, ptWeek)`.
  다음 차례는 `todayDay.ts nextOf` — PT 에서 한 부위를 그날 · 다음 날(힘들었으면 하루 더) 피한다. 프리미엄(`routine_reco`)일 때만 `appStore.ptSmart` 가 켜지고, 오늘 · 운동 · 코치 · 위젯 · 알림이 모두 같은 날을 말한다. `nextDayIdx` 를 화면에서 바로 부르지 않는다.
- **해지 이유**(2027-01-01 대표) — 해지가 **끝난 뒤에만** 묻는다: 구독 화면의 줄(`LeaveWhyRow`)과 오늘 탭에서 한 번 뜨는 창(`onceNote` kind 'left', 권유와 같은 장부) → `app/leave-why.tsx` → 의견(`feedback`, where `leave`). 규칙 · 처리방침이 그대로라 서버 배포 없이 된다. 해지하러 가는 길(LeaveSheet · manageSub)에는 칸을 더하지 않는다. 관리자는 '회원 의견'과 '회원 현황'의 그 사람 아래에서 본다.
- **훅은 이른 return 앞에**(2027-01-01) — 오늘 탭의 return 뒤에 훅을 더해 로그인 · 로그아웃 순간 화면이 멈춘 채 배포됐다. 시험 `hookOrder0101` 이 app · src 전체를 본다.

## 건강 앱 연동 — 스마트워치 (2026-12-14, 1.1.2 = nativeRev 4 빌드부터)

- 워치를 직접 붙이지 않고 **Apple 건강(HealthKit) · Health Connect 하나로** 받는다 — Apple Watch · 갤럭시 워치 · 가민 · 핏빗 · 스마트 체중계가 다 여기에 기록을 쌓는다.
  모듈 `@kingstinct/react-native-healthkit`(+ nitro-modules) · `react-native-health-connect` 5.2.0(6.x 는 RN 0.89 필요). 안드로이드 minSdk 26.
- 코드 `src/services/health/` — `impl.ios.ts` · `impl.android.ts` · `impl.ts`(웹 · 빈 자리), 모듈은 **`nativeRev() >= NATIVE_REV_HEALTH`(4)일 때만 require**. 화면 `app/profile/health.tsx`(설정 › 연결, 옛 빌드 · 웹에선 안 보임).
- 가져오기: **체중**(하루 한 건, `weights` 에 `src: 'health'`, createdAt = 잰 시각, 문서 id = stableDocId → 중복 없음, 앱 켤 때 `refreshData` 끝에서) · 오늘 걸음 · 활동 칼로리(화면만) · 운동 중 심박(완료 화면, 저장 안 함).
  보내기: 끝낸 운동(`persistLog` 에서 `exportWorkout`, 근력 / 유산소 기구별 종류).
- **건강 앱에서 온 정보는 AI(Anthropic)에 보내지 않는다**(Apple 5.1.3 · Health Connect 정책) — 서버 `coach/context.ts` 가 `src: 'health'` 체중을 빼고, 앱 코치 화면도 `aiWeights` 로 계산. 새 AI 호출에 체중을 넣을 때도 거른다. 광고 · 판매 금지. 개인정보처리방침 1절 `#health`.
- `firestore.rules validWeight` 가 `src in ['profile','health']` — **규칙을 먼저 배포**.
- Health Connect 권한 창의 '개인정보처리방침' 신호는 `plugins/withHealthRationale.js` 가 만든 작은 화면이 받아 방침(`/privacy#health`)을 연다(app.json 에서 health-connect 플러그인보다 **앞**에).
- 스토어: Play Console 앱 콘텐츠 › 건강 앱 선언 + Health Connect 데이터 유형 신청, ASC 앱 개인정보(건강 · 피트니스) · HealthKit 기능. 실제 기기 확인은 TestFlight · 내부 테스트에서만(Expo Go 불가).

## 의견 · 오류 보내기 — 지인 테스트 (2026-12-14)

- 테스터 화면 `app/profile/feedback.tsx` — 들어오는 곳: **오늘 탭 오른쪽 위 '의견'**(`?from=home`) · 설정 '의견 · 오류 보내기' · 코치 답 아래. 오늘 탭 자리는 12/29 에 스토어 리뷰로 바꿨다가 2027-01-01 에 되돌렸다(선웅: 지금은 의견 받는 게 먼저) — 다시 바꾸려면 선웅에게 먼저 묻는다. 리뷰는 설정 '스토어에 리뷰 쓰기'. 종류(오류 · 불편 · 제안 · 기타) · 글(2,000자) · 사진 최대 4장.
- 관리자 화면 `app/profile/feedback-admin.tsx`(관리자 탭 › 테스터 의견) — 상태(새 의견 · 확인함 · 고침) 거르기, 카드를 펼치면 사진 · 앱 정보 · 메모, 상태 · 메모는 바로 저장.
- 저장 `src/services/feedback.ts`: `feedback/{id}`(본문 + `app` = 플랫폼 · OS · 기기 · 버전 · 코드 푸시 id · nativeRev, `appInfo.ts`/`.native.ts`) · `feedbackPhotos/{id}_{n}`(긴 변 1280px JPEG data URL ≤ 700KB).
  **Storage 가 아니라 Firestore** — RN 의 firebase JS SDK Blob 업로드가 기기에 따라 깨져서. 규칙: 본인 생성만 · 관리자만 읽기 · 관리자는 status · note 만 고침. 계정 삭제가 둘 다 지운다(`accountDelete`).
- **새 의견 알림(12/31 대표)** : 의견 문서가 생기면 서버 `functions/src/feedbackPush.ts` 가 관리자 폰에 푸시를 보낸다(글 · 이름은 넣지 않는다, `feedbackPushPure.ts`). 받을 폰은 `adminPush/{주소}`(앱 `src/services/feedbackPush.ts` — 관리자가 앱을 켜면 알림 권한이 있는 폰은 저절로, 없으면 테스터 의견 화면의 스위치로). 누르면 `/profile/feedback-admin`.
  아이폰은 Expo 주소(지금 빌드로 된다, EAS 에 애플 푸시 키 있음). 안드로이드는 **1.1.5 (28) 부터** 구글(FCM) 주소로 서버가 바로 보낸다(같은 Firebase 라 EAS 에 FCM 키를 넣지 않아도 된다). `google-services.json` 은 공개 값이라 저장소에 있다.
  회원 폰에서는 주소를 만들지 않는다(`plugins/withQuietPush.js` 가 자동 준비를 끈다). 회원에게 서버 푸시를 보내기로 하면 그때 개인정보 처리방침 · Play 데이터 보안 양식부터 고친다.
- **방금 보던 화면이 저절로 한 장 붙는다(12/31 대표)** : 의견 버튼이 `openWithShot`(`src/services/feedbackShot.ts`)으로 화면을 찍고 연다. 찍는 부품 `react-native-view-shot` 은 **12/31 뒤에 만든 빌드부터** 들어 있고, 없는 빌드 · 웹은 사진 없이 열린다. 보내는 사람이 ×로 뺄 수 있다.
- 사진 고르기: 웹은 `<input type=file>`, 앱은 **웹뷰(nativeRev ≥ 3) 안의 `<input type=file>`**(`components/feedback/PhotoPicker.native.tsx`) — 1.1.x 빌드에 사진 고르기 네이티브 모듈이 없어서. 줄이기는 `shrink.ts` 한 벌(웹 · 웹뷰 같은 코드). 1.1.0(nativeRev 2)은 글만.
- 아이폰 사진 고르기 창의 '사진 찍기'는 카메라 권한 문구(`NSCameraUsageDescription`, 지금은 사진으로 내 몸 맞추기 설명)를 쓴다 — 12/25(1.1.4 빌드부터) 음식 · 의견 사진까지 적고 영 · 일 · 중 문구를 넣었다(app.json `locales` · `locales/*.json`).

## 스토어 심사 대비 (2026-11-16)

- **AI 데이터 전송 동의**(Apple 5.1.2(i)) — `src/services/aiConsent.ts` `askAiConsent()`. AI 플랜 · 식단 · 코치 · 체크인 리포트가 서버를 부르기 전에
  처음 한 번 묻고 계정별로 기기에 기억한다(MY › 설정 스위치로 철회). 거절하면 AI 를 안 부른다(플랜 · 식단 기본 구성, 체크인 `noAi` → 템플릿, 코치 안내 문장).
  **동의를 받는 네 곳에는 받는 회사 이름까지 적는다**('외부 AI 서비스(Anthropic, 미국)', 12/31 심사 점검). 애플이 '누구에게 보내는지 앱 안에서 밝히라'며 돌려보내는 것이 흔한 거절이다(5.1.2(i)). 동의가 아닌 안내 · 소개 화면에는 이름을 적지 않는다(12/25 · 12/30 대표). 이름 · 나라 · 보내는 항목 · 방침 안내 가운데 하나도 빼지 않는다.
  **새 AI 호출을 더하면 반드시 이 동의를 먼저 거친다.** 보내는 항목을 바꾸면 동의 문구(`AI_CONSENT_TEXT`)와 개인정보처리방침 3절도 같이.
- **AI 답변 신고**(Google Play 생성형 AI 정책) — 코치 답 아래 '신고' → `aiReports`(본인 생성만, 관리자만 읽음, 계정 삭제 때 삭제).
- 최소 나이 14세(`body.ts` FIELD_RANGE, 약관 · 개인정보처리방침과 같게).
- iOS 무료 체험 문구는 체험 자격이 있을 때만(`storeIap.native.ts` `checkTrialOrIntroductoryPriceEligibility`).
- **12/7 iOS 1.1.1 거절 3건 대응**:
  - 5.1.1(v) 가입 없이 둘러보기 — 로그인 화면 '가입 없이 둘러보기' → `/browse`(운동 루틴 `/routine` · 종목과 자세 `/browse/form` · 계산 근거 `/sources`).
    라우팅 가드 `PUBLIC_ROOTS`(app/_layout.tsx)에 있는 화면만 로그인 없이 열린다 — **새 공개 화면은 서버를 쓰지 않는 것만** 넣는다.
    둘러보기 중 '내 플랜으로' · 기록 저장은 가입 안내(`GuestJoin`), 종목 목록은 `src/components/FormLibrary`(운동 탭과 같이 씀).
  - 1.4.1 계산 근거 · 출처 — `src/data/sources.ts` 한 곳(식 · 논문 링크) → `/sources`. 숫자가 나오는 화면에 `SourcesLink`(식단 · 내 몸 · 계산 결과 · 프로젝트 카드 · 설정 › 정보).
    **엔진 식(칼로리 · 단백질 · 체지방 · 속도 · BMI 기준)을 바꾸면 sources.ts 도 같이.**
  - 2.1(b) 결제 오류 — 스토어 오류는 `storeMsg`(billingService)가 한국어 안내 + RevenueCat 코드(예: `(STORE_PROBLEM)`)로 보여 준다. 상품 목록은 한 번 더 받아 보고,
    이미 산 구독(PRODUCT_ALREADY_PURCHASED · RECEIPT_ALREADY_IN_USE)은 복원으로 잇는다. 심사 계정은 iPad · 한국 스토어였고 RevenueCat 에 구매 기록 없이 실패했다(원인 미확정).

## AI 코치 식단 카드 · WARNING

- `aiCoach` 는 JSON `{ next, text, meal, warning, cheer }` 를 받아 `{ reply, meal, warning, cheer, next, quota }` 를 돌려준다(카드 계산 `functions/src/coachMeal.ts`).
  음식 kcal · 단백질은 서버 식품표로 다시 계산(표에 없는 음식만 AI 값 + approx), "목표의 N%" 는 앱이 보낸 `dayKcal`(엔진 값) 기준.
  화면은 `src/components/CoachCards.tsx`. 식품표에 음식을 더하면 카드 숫자가 더 정확해진다.

## 식단 기록의 나머지 영양 성분 — foodNut 곁표 (2026-12-23)
- 음식표(`functions/data/foodDb.json.gz`, 열량 · 단백질)의 열쇠마다 탄수화물 · 지방 · 당류 · 나트륨 · 무기질 · 비타민 20가지를 붙인 곁표: `functions/data/foodNut.json` + `foodNut.bin.gz`. 만드는 법 · 채움률 · 어림 검증은 `scripts/food-db/README.md`.
- 서버 `functions/src/foodNut.ts` → `photoMeal.ts` 가 표에서 정한 항목에만 `x`(단위 1 당 성분) · `xe`(어림한 성분 열쇠 목록 — 프랜차이즈 탄 · 지, 브랜드 메뉴 · 상품의 무기질 · 비타민)를 싣는다. 화면에서 어림은 공식 값과 구분해 보인다. AI 어림(approx) · 옛 값 그대로(kept) 항목에는 싣지 않는다.
- 앱 `src/utils/mealNut.ts`: 공식 자료에 없는 성분은 열쇠가 없다 — **0 이 아니라 '정보 없음'**. 하루 합계(`sumNut`)는 값이 있는 음식만 더하고 '몇 개 중 몇 개 기준'을 같이 낸다. 칼로리를 손으로 고치면 `withoutNut` 으로 뗀다.
- 음식표를 다시 만들 때는 `build_food_db.py … nut` 으로 곁표도 같이. 열쇠 지문이 안 맞으면 서버는 곁표를 쓰지 않는다.
- 아직 안 한 것: 군 급식 · 영양성분표 사진 · 코치 신호 · 마그네슘 · 아연 등 나머지 성분. 계획은 프로젝트 문서 `claude/militarytracker-diet-db-plan.md`.

## 영양 상세 — 비타민 · 무기질 (2026-12-25)
- 화면 `app/nutrition.tsx`(`/nutrition?d=날짜`, 식단 탭 목표 카드에서). 하루 · 최근 7일 평균. 기본 성분 · '넘지 않게 볼 것'(나트륨 · 당류 · 포화지방 · 콜레스테롤)은 누구나, **비타민 · 무기질 10가지와 '적게 기록된 성분'은 구독**(`Feature 'nutrition'` — 앱 · 서버 열쇠를 같이 둔다. 앱 안 계산이라 서버가 막는 것은 없다).
- 기준은 `src/utils/kdri.ts`(2025 한국인 영양소 섭취기준 원문 요약표, 성별 × 나이 7칸). 고치면 `nutrition.test.ts` 의 원문 값도 같이. 비타민 A · 니아신 상한은 레티놀 · 보충제에만 해당해 싣지 않았다.
- 계산은 `src/utils/nutrition.ts`: 값이 없는 음식은 0 으로 치지 않고, **값이 있는 열량이 절반이 안 되는 성분은 % 대신 '–'**. 7일은 기록한 날만 센다. '적게 기록된 성분'은 3일 이상 기록 · 기준의 80% 미만만, 못 먹는 음식(알레르기) · 라면 같은 간편식은 '많은 음식'에서 뺀다.
- 말: '결핍 · 부족 · 진단 · 치료'를 쓰지 않는다('기준의 62%'), 영양제를 권하지 않는다.
- 골라 담기 표(`eatGuide.json`)에 성분을 붙였다(`scripts/food-db/eatguide/micro.py`): 식당 메뉴 129 · 재료 58 은 20가지 전부(7 · 8번째 칸, 길이 21 — 마지막은 어림 비트), 브랜드 메뉴는 종류 번호(8번째 칸)만 적고 `micro.t`(100kcal 당 값)를 기록할 때 곱한다(`withMicro`, 전부 어림). 맞는 종류가 없으면(에이드 · 소스 · 토핑 …) 붙이지 않는다.
- 아연 · 비타민 E · K · B6 · B12 · 엽산은 넣지 않았다 — 식약처 음식 자료에 없고, 다른 성분에서 계산해 보면 섞인 음식에서 오차 중앙값이 60 ~ 95% 다(마그네슘 43%).

## 1.1.3 심사 빌드 전 합치기 (2026-12-24 새벽)
- main 에 합친 클라이언트 브랜치: `workout-ux`(숫자판 · 굴림자 · 알림 버튼 · 휴식 재알림) · `rest-rule`(권장 휴식) · `ux-real-user`(목표 몸 도착 · 완주 보상) · `zh`(중국어 간체). `set-pad` · `tester-preview-1224` 는 그 안에 들어 있다. 충돌은 번역 사전뿐(열쇠 단위로 양쪽 다 남김).
- **`cut-12m`(감량 카드 12개월)은 합치지 않았다.** ① `ux-real-user` 의 도착 판정(goalReached)과 맞물려 12개월 계획이 4개월째에 '목표 몸 도착'이 된다(그쪽 시험 `progress.test.ts` 가 깨짐 — 끝 체중이 감량 끝 체중보다 무거운 계획을 도착 판정이 모른다). ② 앱과 functions 를 같이 내보내야 하는데 스토어 1.1.2 앱은 옛 코드라 개월 수가 어긋난다. 도착 판정을 단계(감량 · 고정 · 린매스업)별로 고친 뒤 합친다.
- 완주 보상은 서버 `serverConfig/reward` 문서가 있어야 켜진다(없으면 꺼짐). **심사 중에는 켜지 않는다.** 일수는 12개월 이상 90일 · 6~11개월 30일 · 그보다 짧으면 없음(12/24 클라이언트, `REWARD_TIERS`). 문서의 `tiers: { "12": 90, "6": 30 }` 로 바꾼다.
- 중국어 사전은 영어 사전과 열쇠 · 순서가 같아야 한다(`i18nZh.test.ts`) — 새 문장을 넣으면 `zh/ui.json` 에도 같은 자리에.
- 다른 플랫폼 이름을 iOS 화면에 내지 않는다(Apple 2.3.10): 건강 앱 문구는 iOS 'Apple 건강' · 안드로이드 'Health Connect' 로 나눴다(welcome · coach-guide).
- `plugins/withOptionalCamera.js`: 안드로이드 카메라를 required=false 로 — 안 그러면 Play 가 카메라 없는 기기에서 앱을 숨긴다.
- **심사 빌드를 만든 뒤 1.1.3 으로 보내는 코드푸시는 심사관 기기에도 간다**(런타임 · 채널이 같다). 심사 중에는 main 에서 점검한 것만 보낸다 — 테스터 미리보기 브랜치에서 바로 보내지 않는다.

## 1.1.4 — 다음 스토어 심사 버전 (2026-12-25 새벽 합의)
- 테스터가 1.1.3 을 쓰고 있어, 스토어 심사는 **1.1.4** 로 넣는다(같은 버전이면 테스터용 코드푸시가 실제 사용자에게도 간다).
- `claude/release-1.1.4` = main + `app.json` version 한 줄. main 은 1.1.3 에 두고 테스터에게 코드푸시한다. main 이 바뀌면 이 브랜치에 main 을 합친 뒤 빌드한다.
- 1.1.4 빌드에 처음 들어가는 네이티브: `SCHEDULE_EXACT_ALARM`(휴식 알림을 제시간에). 안드로이드 14+ 는 사용자가 폰 설정 '알람 및 리마인더'에서 켜야 한다 — 첫 휴식에 한 번 권하고(`offerExactAlarm`), 설정 › 알림에도 줄이 있다. 선언이 없는 옛 빌드에서는 아무것도 보이지 않는다. `USE_EXACT_ALARM` 은 알람 · 캘린더 앱용이라 넣지 않는다.

## 1.1.5 — 위젯 · 스톱워치가 든 다음 스토어 버전 (2026-12-31)
- `claude/build-1.1.5-1231` = main + app.json(두 폰 공용: version 1.1.5, 아이폰 `withWorkoutLive` · 애플 로그인 · 중요 알림, 안드로이드 `androidPush`). main 의 app.json 은 테스터 버전 그대로 둔다. main 이 바뀌면 이 가지에 main 을 합친 뒤 빌드한다.
- 12/28 에 만든 아이폰 1.1.5 (27) 에는 위젯 · 화면 찍기 부품이 없다. 심사에는 그 뒤 빌드를 넣는다.

## 홈 화면 · 잠금 화면 위젯 (2026-12-31 대표, 1.1.5 (28) 빌드부터)
- 크기: 아이폰 작은 · 중간 · 잠금 화면(원 · 네모 · 한 줄), 안드로이드 2x2 · 4x2. 보이는 것은 오늘 운동 · 이번 주 횟수, 중간(4x2)은 남은 칼로리 · 단백질까지.
- **위젯은 셈하지 않는다.** 앱이 `src/utils/widgetFrames.ts` 로 앞으로 보름 치 장면(자정 · 새벽 4시 · 월요일 · 다시 시작하는 날)을 글자까지 만들어 `src/services/homeWidget.ts` 로 맡기고, 위젯은 시각에 맞는 장면을 그리기만 한다. 그래서 **문구 · 숫자 · 규칙은 코드 푸시로 고칠 수 있고, 모양 · 크기는 새 빌드가 있어야 한다.**
- 그리는 쪽: 아이폰 `modules/workout-live/widget/HomeWidget.swift`(스톱워치와 같은 LiveActivity 칸), 안드로이드 `modules/home-widget/android`. 두 쪽을 같이 고친다. 칸 이름이 어긋나면 `homeWidget1231.test.ts` 가 잡는다.
- 아이폰은 앱 묶음 `group.com.militaryfriends.militarytracker` 로 내용을 나눠 본다. 처음 빌드할 때 EAS 가 애플에 등록하고 서명을 새로 만들므로 **애플 로그인을 물으면 해야 한다**(건너뛰면 서명에서 실패).
- 섭식 이야기를 한 회원 · 몸 정보가 없는 회원에게는 칼로리 칸 대신 이번 주를 크게 보인다. 로그아웃하면 비운다. 칼로리는 잠금 화면에 보이지 않는다(남이 볼 수 있어서).
- 안드로이드 RemoteViews 는 쓸 수 있는 칸이 정해져 있다(`<View>` 를 넣으면 '위젯을 불러올 수 없음').

## 카메라 모듈 — 바코드 · 영양표시 (2026-12-24, 이날 뒤에 만든 빌드부터)
- 네이티브 모듈 `expo-camera` 추가(app.json 플러그인 — 마이크 권한은 뺐다, 안드로이드 `CAMERA` 권한 추가, iOS 카메라 문구에 바코드 · 영양표시 용도 추가). **새로 빌드해야 들어간다.**
- `extra.nativeRev` 는 올리지 않았다(4 그대로): 5 는 소셜 로그인 빌드 번호라 올리면 소셜 버튼이 모듈 없이 켜진다. 대신 `hasNativeCamera()`(`src/utils/nativeBuild.ts`)가 모듈이 실제로 있는지 본다.
- 같은 1.1.3 이라도 12/24 전에 만든 테스트 빌드에는 모듈이 없다 → 카메라를 쓰는 코드는 `src/components/scan/BarcodeCamera.native.tsx` 처럼 **`hasNativeCamera()` 가 참일 때만 require**. 웹은 `BarcodeCamera.tsx`(빈 자리) — expo-camera 의 웹 구현(zxing)을 번들에 넣지 않는다.
- 지금 있는 화면은 관리자 › 앱 배포 › '바코드 읽기 시험'(`app/profile/scan-test.tsx`)뿐 — 새 빌드에서 모듈이 도는지 확인하는 용도. 회원 화면(식단 기록의 바코드 · 영양표시 사진)은 아직 없다.
- 바코드 번호는 `src/utils/barcode.ts` `normGtin` 으로 검증 숫자를 확인하고 13자리로 맞춘다. 원본 표는 `scripts/food-db/README.md` '다른 원본'.

## 운동 영상 (media/README.md)

영상은 앱에 넣지 않는다. 버킷에 올리고 앱은 실행 시 `exercise/manifest.json` 을 읽는다 —
영상 추가에 앱 업데이트가 필요 없다. **저장소는 Cloudflare R2(`militarytracker`)** — 옛 GCS 버킷은 옛 빌드용으로 남겨 둔다.
공개 주소는 `src/data/media.ts` 의 `MEDIA_BASE` 한 줄. `https://media.militaryfriends.co.kr`(2026-12-10 커스텀 도메인 연결 · 옛 r2.dev 는 옛 빌드용으로 켜 둠)
(media/README.md "R2 버킷" 6).

```bash
npm run media:upload -- <부위> --dry   # 매칭표 먼저
npm run media:upload -- <부위>         # 인코딩(최대 1280, CRF 18) · R2 업로드 · 매니페스트
npm run media:r2 -- check              # R2 키 · 공개 주소 · CORS 확인
```

- 원본은 `media/originals/<부위>/` (gitignored). **`assets/` 에 두면 git 에 들어간다.**
- 업로드 후 바뀐 `src/data/mediaManifest.json` 은 커밋한다 (오프라인 스냅샷).
- R2 키는 `media/r2.env`(gitignored)에만 — 앱 코드 · `EXPO_PUBLIC_*` 에 넣지 않는다. 앱은 공개 주소(`MEDIA_BASE`)로 읽기만 한다.
- 버킷 CORS(`media/r2-cors.json`)가 없으면 웹이 매니페스트를 못 읽는다. 버킷을 새로 만들면 재적용.

## 오늘의 팁 — 인스타 자동 연동과 개인별 추천 (2026-12-24, 연동 스위치는 12-25 켬)

대표가 릴스를 올리면 사람 손 없이 앱에 뜨고, 홈 '오늘의 팁'이 그중 그 사람의 오늘 운동에 맞는 한 편을 고른다.

**싣기(서버)** — `guideSync`(10분마다)가 @militaryfriends_official 의 최근 게시물을 읽어 공개 버킷 `military-tracker-96bdd` 의 `exercise/guide/`(`feed.json` · `{릴스 코드}.jpg`)에 쓰고, 앱은 그 파일을 읽어 묶인 10편과 합친다(최신 먼저). 규칙은 `functions/src/guideFeed.ts`(순수), 실행은 `guideSync.ts`.
- 표시 해시태그는 없다. 연동 뒤(`SINCE`)에 올린 릴스는 전부 싣고, 광고 표시가 있는 편 · 가많실 · 제목이나 한 줄이 앱 이야기인 편(앱 안에서 앱 광고를 띄우지 않는다) · 남의 음원이 든 편(인스타가 `media_url` 을 안 준다)만 저절로 뺀다. 그 전 편은 `PAST` 에 릴스 코드로 적은 것만.
- 한 편만 빼거나 넣으려면 Firestore `serverConfig/guideSync` 의 `skip`(빼기 — 앱에 묶인 편도) · `add`(넣기 — 연동 전에 올렸거나 저절로 빠진 편) 배열에 릴스 코드를 넣는다. 배포 없이 다음 번에 바뀐다. 저절로 빠진 편과 까닭은 같은 문서의 `left`.
- 제목 = 캡션 첫 줄, 한 줄 = 둘째 줄, `tags`(부위) · `keys`(무엇에 관한 편인지) = 해시태그. 해시태그 없이 올린 편은 제목에 나온 부위 · 종목으로 맞춘다. 게시물을 지우면 다음 번에 빠진다.

**고르기(앱)** — `src/utils/guidePick.ts`(순수), 화면은 `src/components/TodayTip.tsx`.
- 오늘 종목을 다룬 편 → 오늘 부위 편 → 정보형(크레아틴 · 찬물 샤워처럼 부위 이야기가 아닌 편). 운동을 끝낸 날은 방금 한 운동에 맞춘다.
- 처음 보는 편이 먼저다. 맞는 편을 다 봤으면 본 편을 되풀이하지 않고 정보형으로 넘어가고, 정보형까지 다 봤을 때만 오래전에 나온 편으로 돌아간다. 나온 날 · 열어 본 편은 `guideFeedStore` 가 이 기기에만 적는다 — 카드가 홈 맨 아래라 화면에 0.8초 넘게 보였을 때만 '나온 편'으로 친다(`useTipInView`).
- 어색한 짝은 뺀다 — 감량 중에 증량 이야기(반대도), 월요일이 아닌데 '월요일 가슴날', 집에서 하는 날에 헬스장 기구 이야기. 종목은 편마다 맨 먼저 적힌 해시태그 하나로 맞추고, 줄여 적은 말(`#벤치`)은 부위까지 맞아야 붙인다.
- 첫 운동 전에만 제목 밑에 한 줄(`note`) — 첫 종목을 얼마나 무겁게 시작할지. 운동 화면에는 없는 말이라 남겼고, 맨몸 종목이면 비운다. '오늘의 팁' 이름의 카드를 따로 만들지 않는다.
- 화면은 `GUIDES` 말고 `useGuides()` 를 쓴다. 자동으로 들어온 편(길이 `sec` 가 없다)의 제목 · 한 줄은 캡션 그대로라 `noTr` 로 보인다.

**켜는 순서**: ① 대표가 비밀값 `IG_GRAPH_TOKEN` 을 넣는다(2026-12-25 넣음) ② `guideSync.ts` 의 `ON = true`(같은 날) ③ 함수 배포 — 이 함수만 올려도 된다(`firebase deploy --only functions:guideSync`). 비밀값 없이 ON 을 켜서 배포하면 이 함수만이 아니라 함수 배포 전체가 멈춘다 — 비밀값을 지우려면 ON 을 먼저 false 로 되돌려 배포한다.
- 토큰은 '만료 없음'으로 만든다(갱신 코드 없음). 마지막 실행 결과는 Firestore `serverConfig/guideSync` — 토큰이 죽으면 `error` 에 남고 앱 목록은 마지막 상태로 멈춘다.
- `error` 가 `API access blocked`(code 200, `blocked: true`)면 토큰이 아니라 **메타가 그 토큰을 만든 앱을 제한한 것**이다(2026-12-30 저녁부터). 메타 개발자 화면(developers.facebook.com → 앱 → 알림 · 필수 조치)에서 사유를 풀거나 새 앱으로 토큰을 다시 만든다. 그동안 서버는 한 시간에 한 번만 다시 묻고, 앱 목록은 마지막 상태로 남는다.
- 이 버킷은 '옛 GCS 버킷'이다. 목록 · 표지가 여기 있으니 지우지 않는다(R2 키는 서버에 없다).

## 안드로이드 릴리스 빌드와 R8 (2026-11-15 — 3D 로 앱이 죽던 원인)

- SDK 58 템플릿(expo 58.0.2x)은 **릴리스 빌드에서 R8(코드 줄이기 · 이름 바꾸기)이 기본으로 켜진다**(`android.enableMinifyInReleaseBuilds=true`).
  Expo Go · 개발 빌드 · iOS 에서는 안 보이고 스토어 빌드에서만 터지는 문제가 여기서 나온다.
- **expo-gl 58.0.4 는 R8 과 같이 못 쓴다** — C++ 이 자바 `GLContext.flush()` 를 이름으로 찾는데(`EXGLJniApi.cpp` GetMethodID) 지켜 주는 규칙이 없다.
  이름이 바뀌면 첫 GLView 가 뜨는 순간 네이티브에서 죽는다(로그인 직후 흰 화면 → 종료, JS 로 못 잡음).
- 그래서 app.json 의 `expo-build-properties` 로 **R8 을 끄고**(`enableMinifyInReleaseBuilds: false`), 다시 켜도 되게 `-keep class expo.modules.gl.** { *; }` 도 넣어 두었다.
  R8 을 다시 켜려면 3D · 결제 · 알림을 안드로이드 릴리스 빌드(내부 테스트)에서 직접 확인한 뒤에.
- 이 설정이 든 빌드는 app.json `extra.nativeRev` 2 를 품고 있다. `engine.native.ts` 는 안드로이드에서 **빌드에 묻힌** nativeRev 가 2 보다 작으면 3D 를 띄우지 않는다
  (옛 빌드가 코드 푸시를 받아도 죽지 않게). 네이티브 설정을 또 바꾸면 nativeRev 와 `NEED_NATIVE_REV` 를 같이 올린다.
- 3D 로 두 번 연달아 죽으면 그 기기는 3D 를 끈다(`glGuard`). MY 탭 맨 아래 '3D 표시 꺼짐 · …' 에 마지막 단계(view → context → model → renderer → frame) · 기기 · OS 가 나온다.

## 주의할 것

- **가로 스크롤러에 `flexGrow: 0` 만 쓰지 말 것.** RN·RN-Web 의 `ScrollView`
  기본 스타일이 `{ flexGrow: 1, flexShrink: 1 }` 이라 `flexShrink: 1` 이 남고,
  같은 컬럼의 세로 리스트에 눌려 잘린다. 반드시 `flexShrink: 0` 을 함께 준다.
- **구독 경계선은 `src/config/entitlements.ts` 의 `PRO_FEATURES` 한 곳**에서 정한다.
  바꿀 때 `functions/src/entitlement.ts` 의 `Feature` 키도 같이 맞춘다.
  판정 로직도 `src/utils/subscription.ts` 와 `functions/src/entitlement.ts` 두 벌이다.
- **`users/{uid}.sub`·`usage`·`role` 은 Cloud Functions 만 쓴다.** 규칙은 이 필드의 추가·수정·**삭제**를
  전부 막는다(`diff().affectedKeys()`). `!('sub' in request.resource.data)` 식 검사는 `deleteField()` 를
  통과시키므로 쓰지 말 것. `users` 문서 삭제도 클라이언트에 없다 — 지우고 다시 만들면 같은 우회가 된다.
  AI 콜러블은 `requirePro` → `consumeQuota` 순서를 지킨다. 화면 잠금은 보조 수단일 뿐이다.
- **`functions/src/index.ts` 에서 `setGlobalOptions` 는 `export … from './subscription'` 보다 위에** 있어야
  sub*/accountDelete 도 리전·maxInstances 를 받는다(CommonJS `require` 는 소스 순서대로 실행된다).
  `subscription.ts` 는 순서에 기대지 않도록 `region`/`maxInstances` 를 따로 명시해 두었다.
- 배포는 **규칙 먼저, 함수 나중**. 순서를 바꾸면 그 사이에 클라이언트가 `sub` 를 쓸 수 있다.
- **Firebase 웹 설정은 `src/config/firebasePublic.ts` 에 커밋돼 있다.** 공개 값이다. `.env` 는 gitignore 라
  EAS 빌드에 실리지 않고, Expo 대시보드 환경변수도 비어 있어 프로덕션 빌드가 죽었었다.
- **`firebase.json` hosting `ignore` 에 `**/node_modules/**` 를 넣지 말 것.** Expo 웹 export 는 벡터 아이콘 폰트를
  `dist/assets/node_modules/...` 에 두는데 그 패턴에 걸려 배포에서 빠지고 탭 아이콘이 전부 깨진다.
- **secret 버전은 배포 시점에 함수에 고정된다.** 최신 버전을 쓸 거라고 가정하지 말 것.
  `functions:secrets:destroy KEY@N` 을 `--force` 없이 먼저 돌려 어떤 함수가 그 버전을
  쓰는지 경고를 읽고, 사용 중이면 함수를 먼저 재배포해 새 버전에 묶은 뒤 지운다.
  `functions:secrets:prune` 는 버전 단위로 정리해 주지 않는다.
  재배포는 소스 해시가 같으면 통째로 건너뛴다("No changes detected") — 바인딩만
  바꾸려면 소스를 한 줄이라도 바꿔야 한다.

## 바코드로 담기(12/24 · 브랜치 `claude/barcode`)
- 화면 `app/barcode.tsx`, 계산 `src/utils/barcodeItem.ts`, 서버 `functions/src/barcode.ts`(콜러블 `barcodeLookup`), 표 `functions/data/barcode.tsv.gz`. 자세한 것은 `scripts/food-db/README.md` 끝.
- **기본 꺼짐**: `serverConfig/barcode { enabled: true }` 가 있어야 식단 탭에 버튼이 보인다. 함수 배포 전 · 문서 없음 · 카메라 모듈 없는 빌드에서는 아무것도 보이지 않는다.
- 숫자는 음식표 값만 쓴다(AI 없음). 표현은 '읽기'로 통일한다(영어 scan · 중국어 扫描 은 금지어).
- 1.1.3 심사 빌드에 섞이지 않게 main 에는 대표 확인 뒤 합친다.

## 부대 식단 한 번에 담기(12/25)
- 화면은 골라 담기(`app/eat.tsx` '부대 식단'), 계산 `src/utils/mess.ts`, 서비스 `src/services/mess.ts`, 서버 `functions/src/mess.ts`(콜러블 `messMenu`) · 순수 함수 `messPure.ts`.
- **기본 꺼짐**: `serverConfig/mess { enabled: true }`. 꺼져 있으면 칸이 없다.
- **부대는 `MESS_UNITS` 9곳만** — 공공데이터포털 이용허락이 '제한 없음 · 제0유형'이고 이번 달 식단이 있는 곳(12/23 확인). '변경금지(제3유형)' 부대(육군훈련소 등)는 이름을 다듬고 성분을 붙이는 것이 '변경'일 수 있어 넣지 않는다. 조건을 확인하지 않고 더하지 말 것.
- 열량은 식단표 값 그대로, 단백질 · 나트륨 …은 같은 이름 음식의 열량당 비율로 추정(`xe` · '추정' 표시). 이름이 안 맞으면 '단백질 정보 없음'(12월 메뉴 기준 약 8%).
- **저절로 새로 받기(2027-01-02)** — 국방부 사이트는 국내 인터넷에만 답해 서버(구글 클라우드)가 못 받는다. 관리자(`role: admin`)가 폰에서 앱을 켜면 20초 뒤 `src/services/messFeed.ts`가 받아 Firestore `messMenu/{시트 번호}` { at, json } 에 올리고, 서버가 한 시간 안에 새것을 쓴다(배포에 든 `functions/data/mess.json` 과 견줘 새로 받은 쪽). 하루 한 번까지, 이레가 지났거나 식단이 이레 안에 끝날 때만. 받고 읽는 코드는 `src/utils/messSheet.ts` 하나(engine-sync · `npm run mess:update` 도 같은 것). 상태 · 지금 받기는 관리자 탭 › 부대 식단.
- 누가 어느 부대를 골랐는지 서버에 저장하지도 로그에 적지도 않는다(기기 `mt-mess-unit`, 로그아웃하면 지움).

## 다른 앱 기록 가져오기 · 지난 운동 적기(2027-01-02, 회원 의견 "플랜핏 기록을 옮기고 싶어요")
- 화면 `app/history/import.tsx`(가져오기 · 확인), `app/history/add.tsx`(`?d=` 새로 적기 · `?at=` 고치기 · 지우기), 하루를 적는 칸 `src/components/history/DayForm.tsx`. 들어가는 길은 내 기록 맨 아래 · 빈 날의 '적기' · 설정 › 연결 · 기록 3건 이하인 사람의 오늘 탭 카드(`ImportCard`).
- 국내 앱(플랜핏 · 번핏 · 플릭)에는 기록을 내보내는 길도 읽어 갈 길도 없다. **그 앱의 아이디 · 비밀번호를 받아 대신 들어가지 않는다.** 그래서 1) 기록 화면을 내리며 녹화한 영상 하나(캡처 여러 장도) 2) CSV(Hevy · Strong · FitNotes · Fitbod · 한국어 표) 3) 붙여 넣은 글 4) 직접 적기.
- 영상: 웹뷰 안(`src/components/import/screensSrc.ts`)에서 겹치지 않는 화면만 고른다. 영상은 폰 밖으로 나가지 않는다. 고른 화면을 네 장씩(`utils/screenReader.ts`) 서버 `aiCoach` 의 `screens` 갈래(`functions/src/workoutPhoto.ts`)로 보낸다. AI 는 적힌 글자만 옮기고, 잇기 · 종목 맞추기 · 해 짐작 · 파운드는 코드가 한다(`utils/importLog.ts`). **못 읽은 묶음 뒤의 날짜 없는 세트는 앞 날에 붙이지 않는다**(날짜를 회원이 고른다).
- **2027-01-09 0시(방침 1.7 시행일)부터 모두에게 저절로 열린다**(대표 1/2, `screensOpen`). `serverConfig/workoutPhoto { enabled: false }` 면 닫히고 `true` 면 그 전에도 열린다. 닫혀 있으면 녹화 · 캡처 칸만 없고 파일 · 글 · 직접 적기는 된다. 관리자 계정에는 꺼져 있어도 보인다(먼저 써 보기, 아이폰 영상 고르기도). 요금제와 상관없이 로그인만 있으면 되고 하루 80번(320장, 한도 `screens`).
- **아이폰 1.1.5 까지의 빌드는 영상을 못 고르게 한다**: 마이크 설명 글이 없어, 고르기 메뉴에서 '비디오 찍기'를 누르고 찍으면 앱이 꺼진다. 설명 글이 든 빌드(`nativeParts.webVideo`, 1.1.5 다음부터)에서 저절로 열린다. 그 전에 열려면 같은 문서에 `iosVideo: true`(꺼질 수 있는 것을 알고 켠다).
- 넣은 기록에는 `src: 'import' | 'manual'`, 가져온 묶음에는 `imp`(같은 표로 한꺼번에 되돌린다). 규칙 `validLog` 가 이 둘을 허용해야 저장된다 — **규칙을 앱보다 먼저** 배포한다. 고치기 · 지우기는 `src` 가 있는 기록만. 건강 앱에는 보내지 않는다.
- 종목 이름은 `exSearch.exByName`(이름 · 별명과 똑같을 때)만 저절로 맞춘다. 안 맞는 이름이 보이면 `src/data/exerciseAlias.ts` 에 별명을 더한다.
- **시중 앱 64개의 화면으로 맞춘 것**(1/2, 시험 `importApps0102.test.ts`): 화면은 두 모양이다(날마다의 기록 / 한 종목의 날짜별 기록). 날짜가 '3일 전 · Monday' 면 AI 는 글자(`when`)만 옮기고 `importText.datesIn` 이 찍은 날(`utils/shotAt.ts`, 파일 이름 → 파일 시각)부터 센다. 그런 날이 있을 때만 확인 화면에 '화면을 찍은 날'이 나온다. 해가 없으면 요일 · 이어지는 차례로 안다. 이름이 위로 지나간 세트(`name: ''`)는 앞 화면의 같은 자리 종목에, 요약 한 줄(`sum`)은 자세한 세트가 있으면 버린다. 단위가 어느 화면에도 없으면 묻는다(`unitIn`).
- `matchEx(name, loaded)`: 무게가 적힌 'Squat · 스쿼트 · 풀업'은 바벨 스쿼트 · 중량 풀업이다. loaded 없이 부르면 맨몸이 되어 무게가 사라진다. 무게가 안 보이는 기구 종목은 0kg 으로 적지 않고 세트 수만 남긴다.
- 유산소는 시간이 적혀 있을 때만 따로 한 건으로(`logsOf`, 앱의 유산소 기록과 같은 모양). 기구에 넣은 값이 다 적혀 있으면 우리 기구로, 아니면 `cardio_other`(이름과 시간만). 안 적힌 속도 · 경사를 채우지 않는다.
- 몸무게도 옮긴다(1/2 대표): 화면 · 글('체중 72.5kg') · 몸무게 CSV. `weights` 에 `src: 'import'` · `imp` 로 그날 낮 12시에 놓고, 이미 적힌 날은 뺀다(`bodiesOf`). 되돌리기는 운동과 함께(`undoImport`). 방침 1.7 의 보내는 것 · 모으는 것에 '체중'이 적혀 있다.
- 가져온 운동으로 내 루틴(`utils/routineFrom.ts`): 이름이 되풀이되면 이름으로, 아니면 종목이 겹치는 날끼리 묶는다. 바로 바꾸지 않고 '루틴 직접 만들기'(`app/routine/new.tsx`)에 채워 둔다. 그 화면에서도 가져온 기록이 있으면 '가져온 운동으로 채우기'가 나온다.
- Anthropic 구조화 출력은 null 을 함께 받는 칸이 16개까지다. `SCREENS_SCHEMA` 에 칸을 더할 때는 없으면 0 · 빈 글자로 받는다(시험이 센다).
- 화면 고르기(`screensSrc.ts`)는 **움직이는 곳만** 견준다. 달력이나 종목 이름이 위에 붙어 있는 앱, 달력에서 날만 바꾸는 앱에서 날이 통째로 빠지던 것을 고쳤다. 고칠 때는 여섯 모양(달력 고정 · 날 누르기 · 옆으로 넘기기 · 초시계 · 종목별 · 목록에서 들어가기)의 녹화를 만들어 빠진 세트가 없는지 본다.
- 기기에는 최근 60건(`LOGS_KEEP`, `utils/merge.ts`)만 이어져 있게 둔다. 그보다 옛 기록을 사이를 비운 채 끼워 넣으면 달력이 '다 읽었다'고 여긴다.

## 세트 수 · 없는 기구 · 부대 급식 (2027-01-02, 회원 의견 세 가지)

- **세트 수** — 루틴의 그날마다 `PlanDay.sets`(종목 id → 세트)에 회원이 정한 수만 적는다. 없으면 앱이 정한 수(`prescription`, 레벨별)이고, 추천과 같은 수로 돌아가면 열쇠를 지운다.
  세트 수가 필요한 곳은 `prescription(e, lv, own)` · `baseItems(ids, lv, own)` · `sessionMinutes(…, own)` · `fitCtx(profile, rest, own)`에 그날의 `sets`를 넘긴다(`useDaySets` · `daySetsNow`). 안 넘기면 화면마다 수가 달라진다.
  종목을 바꾸면 따라가고(`swapInDay`), 빼면 지운다(`keepSets`). 저장 규칙은 날 안의 열쇠를 보지 않아 그대로다. 정하는 곳: 운동 탭 편집 · 직접 만들기 · 종목 화면(`InMyPlan`) · 운동 중 '다음에도 N세트로'. 가져온 운동으로 만든 루틴은 하던 세트 수를 그대로 쓴다.
- **없는 기구** — 못 하는 종목을 만난 자리마다 '이 기구가 없어요'(종목 화면 · 편집의 빼기 창 · 운동 중 종목 교체). 계산은 `src/utils/noGear.ts`, 묻고 저장하는 것은 `src/services/noGear.ts`. 못 하게 된 종목만 바꾸고 루틴을 다시 짜지 않는다.
  '그 밖의 머신'(mc.etc)은 여러 기계를 묶은 이름이라 기구 목록은 두고 그 종목만 바꾼다. 미리 만든 루틴(`routine/[routineId]`)도 기구를 골라 둔 사람에게는 `fitRoutine`으로 맞춰 넣는다.
  기구 고르기로 가는 길: 운동 탭 한 번 안내(`GearCard`) · 운동 탭 아래 '헬스장 기구' · 설정 › 운동 · 내 정보. 모두 `/profile/edit?at=equip`.
- **부대 급식** — 식사 환경 `mess`. 메뉴를 고를 수 없어 AI 를 부르지 않고 `src/utils/messPlan.ts`가 덜 받는 양(밥 · 국물 · 튀김)과 PX 음식만 정한다. 음식 이름 · 값은 음식표(`moreFoods.ts` '병영식 밥 반' · '병영식 가볍게' · '병영식 밥 조금')와 같아야 한다(시험이 서버 표로 다시 잰다).
  한국어 화면에서만 보인다. 저장 규칙 · 함수가 먼저 나가야 한다(규칙이 예전 것이면 '집밥'으로 올라간다). 프로젝트 식단도 이제 시작할 때가 아니라 지금의 식사 환경으로 짠다(aiDiet `food`).
- 부대 식단 자료는 이제 관리자 폰이 저절로 받는다(위 '부대 식단 한 번에 담기'). 1월 2일 기준 6곳은 1월 31일까지, 3곳(5861 · 6685 · 7461)은 1월 식단이 아직 안 올라왔다 — 올라오면 저절로 목록에 나온다.

## "자유중량으로 바꿔줘" · 비슷한 운동 검색 (2027-01-02 저녁, 회원 의견 · 밀프 쪽 의견)
- **코치 AI 는 앱을 바꾸지 못한다**(1/3 부터는 답의 `edit` 칸을 앱이 카드로 보여 주고, 회원이 누르면 바뀐다 — 아래 절). 회원이 "자유중량 루틴으로 바꿔" 달라고 했는데 말로만 답했고, "바꿔달라고" 에는 등 종목을 빼라고 했다. 그래서 바꿔 달라는 말은 앱이 먼저 받는다(`services/coachAnswer.ts`, 질문 횟수를 쓰지 않는다).
  · 기구로 바꾸기 `utils/coachStyle.ts`: 자유중량 · 머신 · 맨몸 · 바벨 · 덤벨 · 케이블 · 밴드. 같은 부위 · 같은 움직임(`patternOf`)에서만 고르고 없으면 그대로 둔다. 수첩의 `style` 노트 → 창 `AskSheet.StyleAsk`(오늘만 · 루틴 전체 · 지금 하는 운동) → 되돌리기. 다 알아들은 말(`full`)만 앱이 답하고, 일부만 알아들었으면 코치가 답하고 말풍선 아래 버튼만 남는다. 서버에는 `move` 로 알린다(서버가 아는 이름).
  · "바꿔달라고" · "그렇게 해줘" `coachHearPlan.changeAsk` → `changeHere`: 마지막 답의 버튼 → 안 누른 부탁 → 앞에서 말한 기구 → 코치가 적어 준 운동. 못 찾으면 어떻게 말하면 되는지 알려 준다. 식단 · 아픈 곳 이야기 뒤면 코치가 답한다.
  · 부위로 빼기 · 남기기 `hearPart`("등 운동 빼줘" · "오늘은 가슴만 할래"). 살 이야기("가슴 빼고 싶어")는 읽지 않는다. 오늘 없는 부위면 없다고 말한다(`partMissing`).
  · 서버 프롬프트(WORKOUT)에 '바꾼 척하지 않는다 · 말하지 않은 부위를 빼라고 하지 않는다' 한 줄. 실제 모델 평가는 아직 안 했다(로컬 키 없음).
- '이 답이 틀렸어요' 는 바로 앞에 회원이 한 말 둘까지 같이 보낸다(화면에 보인다).
- **비슷한 운동** `exSearch.exLike`: 찾은 종목 아래에 같은 움직임 → 같은 세부 부위 → 같은 부위. 종목과 자세 · 종목 추가와 교체 · PT 기록이 같이 쓴다. 넓게 찾은 말(결과 12개 넘음)에는 붙이지 않는다. 새 종목은 `data/joints.ts` 표에 움직임만 적으면 저절로 묶인다.

## 코치 ↔ 운동 · 루틴 · 식단 · 세트 수 개인화 · 요금제 하나 (2027-01-03 대표)

대표 말: "ai코치가 세트수나 중량까지 반영" · "운동할 때 미리 세트수 + 중량 + 횟수" · "식단, 루틴과 기록 모두와 유기적으로 연결" · "고정 3세트가 아니라 개인화".

- **세트 수 개인화** `src/utils/volume.ts`(계산 · 근거 · 우리 규칙이 파일 맨 위에 있다) · `src/services/volumeNow.ts`(언제). 부위마다 일주일 목표(`weekTarget`: 경력 8 · 12 · 16 에서 목표 · 나이 · 집중 부위로 더하고 뺌)를 정하고 루틴을 한 바퀴 돌았을 때 그만큼 되게 나눈다(`tuneSets`).
  새 루틴을 넣을 때 · 조건이 바뀔 때 · 일주일에 한 번. 운동하는 중 · 안 올라간 수정이 있을 때는 건너뛴다. 회원이 정한 수(`PlanDay.sets`)는 건드리지 않고, 앱이 맞춘 수는 `PlanDay.auto` 에 따로 적는다. 직접 만든 루틴은 점검 화면에서 누를 때만.
  **세트 수가 필요한 곳은 `daySets(day)`(회원이 정한 수 → 앱이 맞춘 수)를 넘긴다.** `day.sets` 를 그대로 넘기면 화면마다 수가 달라진다.
- **무게 · 횟수 미리 채우기** `src/utils/aim.ts` `fillOf`: 정해 둔 것(`PlanDay.aim`) → 올릴 차례면 올린 무게(`progression.suggestNext`, 상자에 '그대로' 버튼) → 지난번. 처음 하는 종목의 무게는 지어내지 않는다(밀프 표가 있어야 한다).
- **1/2 버그**: `normalizePlan` 이 다시 읽을 때 `PlanDay.sets` 를 버려서, 회원이 정한 세트 수가 앱을 껐다 켜면 처음으로 돌아갔다. 날에 칸을 더하면 `planner.normalizePlan` 과 `volume0103.test.ts` 의 왕복 시험을 같이 고친다.
- **코치가 읽는 것** `functions/src/coach/record.ts` `<record>`: 무엇을 묻든 루틴(세트 · 정해 둔 무게) · 부위별 일주일 세트와 목표 · 8주 운동일지(31일은 세트까지) · 체중 · (켠 회원만) 먹은 양 합계를 한 벌로 준다. 종목을 물으면 그 종목은 더 앞 기록까지. 판정은 그대로 `<status>` 가 한다 — 숫자만 주면 Haiku 가 크기를 거꾸로 읽는다.
  앞 대화는 `talk.ts` 가 최근 8번 + 같은 이야기(종목 · 음식 · 일정 · 아픈 곳)만 고른다. 대화는 서버에 저장하지 않는다(폰에 100개). 한 말에 주제가 둘이면 `alsoIntents`.
  먹은 양을 4주까지 보는 것은 다시 허락한 회원만(`coachDiet.ts` `yes28`). 예전에 7일로 켠 회원에게는 한 번 묻는다(`askLonger`).
- **말한 대로 루틴에 반영**: 서버 답의 `edit`(change · new · build) → `src/utils/coachEdit.ts` 가 종목 사전 · 지금 루틴과 맞춰 바뀌는 줄을 만들고 → `CoachEdit` 카드 [루틴에 반영하기] → 되돌리기. AI 가 적은 이름 · 날 · 숫자는 믿지 않는다(못 찾으면 '앱에 없는 운동', 무게 · 횟수는 회원이 말한 숫자만 — 서버 `saidOnly`).
  기한이 있는 루틴("1/10까지 홈트")은 전 루틴을 `PlanDay.back` 에 간직하고, 기한이 지나면 오늘 · 운동 탭에서 돌아갈지 묻는다(`BackPlan`). 세트 · 무게 · 기한이 든 말은 앱이 먼저 받지 않고 코치로 보낸다(`utils/coachDetail.ts`).
- **회원 한 명에게 코치 횟수 더 주기** `quotaGrants/{uid}` `{ coach, until }`(서버만, `subPure.grantOf`). 구독이 살아 있어야 쓴다. 계정을 지우면 같이 지운다.
- 평가(1/3, Haiku 5.5 low): 212문항 코드 검사 163 → 159/196(늘어난 것은 대부분 '다음 행동' 이 빈 답), 답 1개 0.7 → 0.8원. 기록을 이어 답하는 40문항은 `scripts/coach-eval/linked.cjs`(1.5 → 2.1원, 캐시가 식었을 때). 생각하기를 켜면 느려지고(느린 쪽 15초) 눈에 띄게 낫지 않아 끈 채로 둔다.
- 배포: 함수 `aiCoach,accountDelete` → 코드 푸시. 규칙 변경 없음.
