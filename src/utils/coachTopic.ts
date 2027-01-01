/* i18n-skip-file */
/**
 * 코치에게 한 말 → 루틴을 바꿔도 되는 이야기인가(12/28 네 번째 검수).
 * 막을 말을 하나씩 더해서는 끝이 없었다. "내일 하체인데 랙이 공사 중이래요" · "어제부터 고관절이 찝혀요" · "아직 힘이 남는데 뭐 더 할까요?" 에
 * 저장된 루틴을 영구히 바꾸는 버튼이 떴다(새 문장 80줄에서 18개). 그래서 거꾸로 본다. 루틴을 바꾸는 버튼은
 *  · 회원이 그 종목을 두고 바꾸고 싶다 · 잘 안 된다 · 넣고 싶다고 했거나(넣기면 '어깨를 키우고 싶어요' 처럼 그 부위도), 루틴 · 기록을 통째로 물었거나,
 *    바꿔 달라고 시켰을 때만. 이름만 나온 말("스쿼트는 그대로 둘게요" · "예전에 스쿼트 많이 했어요")은 아니다
 *  · 남의 이야기("남편은 스쿼트 대신 뭐 하면 돼요?")가 아닐 때만
 *  · 하루짜리 사정(내일 · 주말 · 여행 · 고장)이 섞이지 않았을 때만
 *  · 회원의 말을 **다 알아들었을 때만**(strange, coachLead.ts). "이삿짐 나르고 와서 턱걸이는…" · "晚上要聚餐，深蹲…" · "스쿼트하면 눈앞이 노래져서…" 처럼
 *    하루 사정과 몸 이야기는 끝이 없다. 그것을 다 적는 대신, 모르는 말이 섞이면 루틴을 건드리지 않는다
 * 관절 이야기와 '어깨가 영 이상해요' 같은 말에는 어떤 버튼도 띄우지 않는다(jointTalk — coachAsk planAsk 가 본다).
 * 못 알아들으면 잃는 것은 버튼 하나다. 글은 그대로 보인다. 말을 더할 때는 coachTopic1228.test.ts 에 뜨면 안 되는 문장도 같이 넣는다.
 * 순수 함수. Hermes 에서도 돌게 뒤돌아보기(lookbehind)는 쓰지 않는다.
 */
import { ALL_EX, exById } from '../data/exercises';
import { isAck, isFood, strangeWords } from './coachLead';

export interface AskTopic {
  /** 오늘 · 지금 이야기. 오늘 운동을 끝낸 뒤에 돌아보는 말이 아니면 루틴을 바꾸지 않는다 */
  once: boolean;
  /** 다른 하루 · 잠깐의 사정 · 그대로 두겠다는 말. 루틴을 바꾸지 않는다 */
  away: boolean;
  /** 남이 나온다("친구가 하래요"). 남의 이야기인지 그냥 사정("여친이랑 번갈아 하고 싶어요")인지 앱은 모른다 — AI 가 뜻을 알려 줬으면(want) 그것을 믿는다 */
  someone: boolean;
  /** 못 알아들은 말이 섞였다(바로 앞 두 마디까지). 루틴을 바꾸지 않는다 */
  strange: boolean;
  /** "스쿼트하면 눈앞이 노래져요" — 그걸 하면 어떻다는 말인데 모르는 말이 섞였다. 몸 이야기일 수 있어 어떤 버튼도 띄우지 않는다 */
  odd: boolean;
  /** 그대로 두겠다는 말 · 이미 바꾼 것이 좋다는 말 · 둘을 견주는 물음. 하는 중인 운동도 바꾸지 않는다 */
  keep: boolean;
  /** 다음부터 하겠다는 말 · 다른 날 이야기. 하는 중인 운동을 바꾸지 않는다 */
  later: boolean;
  /** 하던 것에 조금 더 하겠다는 말("오늘 팔도 조금 하고 싶어요"). 오늘 할 날을 통째로 바꾸지 않는다 */
  also: boolean;
  /** 루틴 · 기록을 통째로 물었거나 바꿔 달라고 시켰다 */
  plan: boolean;
  /** 회원이 바꾸고 싶다 · 안 된다 · 넣고 싶다고 말한 종목인가(같은 갈래까지: '로우' → 시티드 케이블로우) */
  named: (id: string) => boolean;
  /** 키우고 싶다 · 약하다고 한 부위의 종목인가 */
  wants: (id: string) => boolean;
  /** 다른 것으로 하고 싶다고 한 부위의 종목인가("가슴 운동이 지겨워요") — 바꾸기 */
  bored: (id: string) => boolean;
  /** 회원이 말한 부위의 종목인가 — 이름이 같은 종목(어깨 · 가슴의 파이크 푸시업) 가운데 고를 때만 쓴다 */
  part: (id: string) => boolean;
}

/** 종목 갈래: ['부위 앱이름' 에서 찾는 말, 회원이 부르는 말(한 · 영 · 일 · 중)]. 여기 없는 종목은 앱 이름 그대로 말했을 때만 알아듣는다 */
const KIN: readonly (readonly [RegExp, RegExp])[] = [
  [/푸시업/, /푸[시쉬]\s?업|팔\s?굽혀|(?:push|press)-?\s?ups?\b|プッシュアップ|腕立て|俯卧撑/i],
  [/벤치프레스|체스트프레스|(?:플로어|스퀴즈|스벤드|길로틴|테이트) 프레스|클라인 덤벨 프레스|JM프레스/, /벤치(?!\s?딥)|체스트|(?:가슴|덤벨)\s?프레스|\bbench(?! dips?)|(?:chest|dumbbell) press|ベンチ|チェスト|ダンベルプレス|卧推|推胸/i],
  [/딥스|딥 머신/, /딥스|\bdips?\b|ディップ|臂屈伸|双杠/i],
  [/^chest .*(?:플라이(?!오)|크로스오버)/, /플라이(?!오)|펙\s?덱|크로스\s?오버|\bfl(?:y|ye|ies|yes)\b|pec deck|crossover|フライ(?!オ)|ペック|クロスオーバー|飞鸟|夹胸|蝴蝶/i],
  [/풀오버/, /풀\s?오버|pull-?over|プルオーバー|上拉/i],
  [/풀업|친업|머슬업/, /풀\s?업|턱걸이|친\s?업|머슬\s?업|철봉|(?:pull|chin|muscle)-?\s?ups?\b|懸垂|チンニング|チンアップ|プルアップ|引体|单杠/i],
  [/풀다운/, /랫\s?(?:풀|머신)|풀\s?다운|\blat pull|pull-?\s?downs?\b|ラット(?:プル|マシン)|プルダウン|下拉/i],
  [/(?:^|[^할])로우(?! 케이블)/, /(?:^|[^할])로우|티\s?바|\brows?\b|\browing\b|ロウ|ローイング|划船/i],
  [/페이스풀|리어델트|풀어파트|리버스 (?:플라이|펙덱)|벤트오버/, /페이스\s?풀|페풀|리어\s?델트|풀\s?어파트|리버스\s?(?:플라이|펙)|벤트\s?오버|face\s?pulls?|rear delt|pull-?\s?aparts?|reverse (?:fly|flye|pec)|bent-?over|フェイスプル|リアデルト|プルアパート|リバース(?:フライ|ペック)|ベントオーバー|面拉|拉开|后束|反向(?:飞鸟|蝴蝶)/i],
  [/레터럴|프론트레이즈|웨이 레이즈|Y레이즈|스캡션/, /레터럴|사레레|(?:사이드|프론트|[yY])\s?레이즈|스캡션|(?:lateral|side|front|y)[- ]raises?|scaption|(?:サイド|フロント|Y)レイズ|平举|上举/i],
  [/오버헤드 프레스|숄더프레스|시티드 덤벨프레스|아놀드|밀리터리|푸시프레스|랜드마인 프레스|Z프레스|브래드포드|비하인드넥|핸드스탠드/, /오버\s?헤드|숄더\s?프레스|숄프|오헤프|(?:덤벨|아놀드|푸시|랜드마인|[zZ])\s?프레스|밀리터리|비하인드|핸드스탠드|물구나무|overhead press|shoulder press|\bohp\b|arnold|military press|push press|dumbbell press|landmine press|behind-the-neck|handstand|オーバーヘッドプレス|ショルダープレス|アーノルド|ミリタリー|プッシュプレス|ハンドスタンド|推举|推肩|肩推|倒立/i],
  [/슈러그/, /슈러그|\bshrugs?\b|シュラッグ|耸肩/i],
  [/데드리프트|랙풀|굿모닝|풀스루/, /데드(?!\s?(?:버그|행))|루마니안|루데|컨벤|랙\s?풀|굿\s?모닝|풀\s?스루|deadlifts?|\bdeads\b|\brdls?\b|romanian|rack pulls?|good mornings?|pull-?through|デッド(?!バグ|ハング)|ルーマニアン|ラックプル|グッドモーニング|硬拉|早安/i],
  [/백익스텐션|하이퍼|슈퍼맨/, /백\s?익|하이퍼|슈퍼맨|(?:back|hyper)\s?extensions?|superman|バックエクステンション|ハイパーエクステ|スーパーマン|挺身/i],
  [/스쿼트/, /스쿼트(?!화)|스쾃|스쿼드|\bsquats?\b|スクワット|深蹲/i],
  [/런지|스플릿|스텝업/, /런지|스플릿|불가리안|불스스|스텝\s?업|\blunges?\b|split squats?|bulgarian|step-?\s?ups?\b|ランジ|スプリット|ブルガリアン|ステップアップ|弓步|分腿|保加利亚/i],
  [/^legs 레그프레스$|^legs 핵스쿼트$/, /레그\s?프레스|핵\s?스쿼트|leg press|hack squat|レッグプレス|ハックスクワット|腿举|倒蹬|哈克/i],
  [/레그익스텐션/, /레그\s?익|레익|leg extensions?|レッグエクステ|腿屈伸|伸腿/i],
  [/레그컬|햄스트링 컬|글루트 햄/, /레그\s?컬|레컬|노르딕|햄\s?레이즈|leg curls?|nordic|ham raise|レッグカール|ノルディック|腿弯举|勾腿/i],
  [/힙쓰러스트|글루트 브릿지/, /힙\s?쓰|힙\s?드러스트|브릿지|hip thrusts?|bridges?\b|ヒップスラスト|ブリッジ|臀推|臀桥/i],
  [/어브덕션|어덕션|클램쉘|사이드워크|하이드런트|글루트 킥백|덩키킥|사이드 레그레이즈/, /어브덕션|어덕션|이너\s?싸이|아웃\s?싸이|킥백|클램쉘|abduct\w*|adduct\w*|kickbacks?|clamshells?|アブダクション|アダクション|キックバック|外展|内收|后踢/i],
  [/카프레이즈/, /카프|calf raises?|calves|カーフ|提踵/i],
  [/^biceps /, /(?:^|[^그트\s])\s?컬(?!러)|(?:바벨|덤벨|해머|케이블|프리처)\s?컬|\bcurls?\b|カール|弯举/i],
  [/푸시다운/, /(?:푸[시쉬]|프레스)\s?다운|(?:push|press)-?\s?downs?\b|(?:プッシュ|プレス)ダウン|下压/i],
  [/^triceps .*(?:익스텐션|크러셔|킥백)/, /트라이셉스|(?:오버헤드|삼두|라잉)\s?(?:로프\s?)?익스텐션|스컬|킥백|triceps extensions?|overhead extensions?|skull ?crushers?|kickbacks?|トライセプス|スカル|キックバック|臂屈伸|碎颅/i],
  [/플랭크/, /플랭크|\bplanks?\b|プランク|平板支撑/i],
  [/크런치|싯업/, /크런치|싯업|윗몸|\bcrunch(?:es)?\b|sit-?\s?ups?\b|クランチ|シットアップ|腹筋運動|卷腹|仰卧起坐/i],
  [/^abs .*(?:레그레이즈|니레이즈)/, /레그\s?레이즈|행레레|니\s?레이즈|(?:leg|knee) raises?|(?:レッグ|ニー)レイズ|举腿|提膝/i],
  [/리스트컬/, /(?:리스트|손목)\s?컬|wrist curls?|リストカール|腕弯举/i],
];

/** 부위를 부르는 말 */
const PART: Readonly<Record<string, RegExp>> = {
  chest: /가슴|갑빠|흉근|\bchest\b|\bpecs?\b|胸板?/i,
  back: /(?:^|[^가-힣])등(?=[이을은도에만과하\s근]|$)|광배|승모|기립근|\bback\b|\blats?\b|\btraps?\b|역삼각|v[- ]?(?:taper|shape)|背[中部]?|逆三角|倒三角|僧帽|斜方/i,
  legs: /하체|다리|[앞뒷허]?벅지|애플\s?힙|햄스트링|대퇴|엉덩이|둔근|(?:^|[^가-힣])힙|종아리|\blegs?\b|thighs?|quads?|hamstrings?|glutes?|\bbutt\b|booty|calves|\bcalf\b|lower body|下半身|下肢|脚|(?:太)?もも(?:裏|前)?|お尻|ハムスト|ふくらはぎ|腿|臀|屁股/i,
  shoulders: /어깨|어좁이?|삼각근|shoulders?|\bdelts?\b|肩[膀部幅]?(?:[后前][面侧部]|中[间束])?|三角筋|三角肌/i,
  biceps: /이두|(?:^|[^가-힣])팔(?!\s?(?:굽|꿈))|알통|\bbiceps?\b|\barms?\b|二頭|力こぶ|(?:二の)?腕(?!立)|二头|手臂|胳膊/i,
  triceps: /삼두|(?:^|[^가-힣])팔(?!\s?(?:굽|꿈))|\btriceps?\b|\barms?\b|三頭|(?:二の)?腕(?!立)|三头|手臂|胳膊/i,
  abs: /복근|식스\s?팩|코어|뱃살|옆구리|\babs?\b|six-?\s?packs?|\bcore\b|obliques?|腹|シックスパック|体幹|核心|马甲线|人鱼线/i,
  forearms: /전완|악력|forearms?|\bgrip\b|前腕|握力|前臂/i,
  full: /전신|full body|全身/i,
};
/** 상체라고 부르면 다리 · 복근 말고 모두 */
const UPPER = /상체|upper body|上半身|上肢/i;
const UPPER_PARTS = /^(?:chest|back|shoulders|biceps|triceps)$/;
/** 키우고 싶다 · 약하다. '더 할까요?' 는 오늘 조금 더 하겠다는 말일 때가 많아 넣지 않는다 */
const GROW = /더\s?(?:해야|하려|넣|키|늘|많|자주|집중|넓|크|두)|고\s?싶|키우|키워|넓히|넓어|넓[은게]|늘리|늘려|늘릴|약해|약한|약점|부족|빈약|작[아은]|좁|얇|가늘|처[져졌진]|납작|밋밋|안\s?(?:커|크|자라)|고민|콤플렉스|발달|보완|강화|집중|추가|넣[어고을]|자극|볼륨|두껍|두꺼|텅\s?비|모자라|만들고|뒤처|뒤떨|\b(?:more|bigger|wider|thicker|stronger|grow\w*|build|add|lag\w*|weak\w*|focus|improve|extra|small\w*|tiny|puny|skinny|thin|narrow|behind|volume|want|throw in|target\w*|hits?|tone\w*)\b|もっと|なりたい|増や|大きく|広[くげ]|太く|鍛え|引き締|やりたい|追加|入れ|足し|想要|弱|足り|小さ|細[いくすめ]|薄[いく]|悩み|コンプレックス|狭|強化|重点|多|加|大|宽|厚|瘦|细|练|不够|不足|小|窄|强|缺/i;
/** 무게가 멈췄다 — 종목 이름과 같이 나오면 그 부위를 키우고 싶다는 말이다("벤치가 3주째 안 올라가요") */
const STUCK = /안\s?(?:올라|늘)|제자리|멈췄|멈춰|그대로(?:예요|라서?|인데|네요?|임)|\b(?:stuck|stall\w*|plateau\w*|not (?:going|moving) up|won'?t (?:(?:go|move) up|budge))\b|上がら|伸びな|伸び悩|頭打ち|上不去|涨不|[不没]涨|卡住/i;
/** 다른 것으로 하고 싶다 */
const SWITCH = /지겨|지겹|질[려렸리림린]|재미\s?없|바꾸|바꿔|바꿀|다른|딴\s|말고|교체|싫|\b(?:bor(?:ed|ing)|tired of|sick of|switch\w*|swap\w*|change|replace|different|other|another|alternative\w*|instead)\b|飽き|つまら|変え|替え|別の|他の|ほかの|以外|换|别的|其他|腻|无聊/i;

/** 그 종목을 두고 바꾸고 싶다 · 잘 안 된다 · 넣고 싶다는 뜻 */
const TROUBLE = /말고|대신|바꾸|바꿔|바꿀|바뀌|교체|대체|다른|딴\s|비슷한|추천|뭐로|뭘로|빼(?=고|면|도|려|줘|주|야|는|자|기|요|\s)|뺄|뺐|그만|(?:^|[^가-힣])안\s?(?:하|할|해|했|맞|돼|되|됐|된|될|올|늘|커|크|먹|와|왔|오|느)|잘\s?안|못\s?(?:하|해|할|함|올|들|버)|싫|질[려렸리림린]|지겹|지겨|재미\s?없|지루|별로|어려|어렵|힘들|힘겨|무서|무섭|두려|겁|불안|부담|귀찮|버거|버겁|자신\s?없|자극|느낌이?\s?(?:안|없)|없(?:어|는|대|네|으|을|다|습|나|고)|차\s?있|사람이?\s?(?:너무|늘|항상|맨날)?\s?(?:많|있)|기다|줄이?\s?(?:길|서)|정체|제자리|멈[췄춰]|넣|추가|고\s?싶|언제|어때|어떨까|해도\s?(?:돼|될)|\b(?:instead|swap\w*|switch\w*|replac\w*|alternative\w*|substitut\w*|other|another|else|different|change|drop\w*|skip\w*|remove|cut out|stop|quit|hate|bor(?:e|es|ed|ing)|tired of|sick of|sucks?|worst|can'?t|cannot|couldn'?t|hard(?:er)?|difficult|tough|struggl\w*|scared|afraid|awkward|weird|don'?t (?:like|enjoy|feel|want)|dislike|(?:doesn|don)'?t have|not (?:working|a fan|feeling)|stuck|stall\w*|plateau\w*|won'?t (?:go|move|budge)|taken|busy|full|crowded|no (?:\w+ )?(?:bench|rack|bar|barbell|machine|cable|dumbbells?|space|room)|without|add|include|throw in|fit in|more)\b|代わ|かわり|変え|替え|以外|他の|他に|ほか|別の|やめ|外し|飽き|つまら|嫌|苦手|難し|きつ|怖|でき(?:ま|な|ず)|合[いわ]|効か|効き|埋ま|空い|空か|空き|ない|ありません|なく|伸び|上がら|入れ|追加|足し|たい|换|代替|替代|别的|其他|除了|不想|不做|不喜欢|讨厌|腻|无聊|没意思|难|怕|不敢|做不|拉不|不会|没感觉|不适合|没有|有人|占|排队|加|去掉|删|上不去|卡住/i;
/** 그대로 두겠다는 말 · 마음에 든다는 말 */
const KEEP = /(?:제일|가장|너무|진짜|정말|완전)\s?(?:좋아요|좋습니다|좋네요|좋더라|재[미밌]|잘\s?맞|마음에)|좋아졌|재밌어[졌요]|\b(?:i|now i|really) (?:love|enjoy|like)(?:d|s)? (?:them|it|this|that|the)\b|(?:大好き|好きに|気に入)|(?:很|挺|越来越)喜欢|안\s?바[꾸꿀꿔]|바꿀\s?(?:필요|생각)|알아서\s?(?:할|하)|(?:바꾸|빼|없애|넣|추가하)지\s?(?:는\s?)?(?:말|마|않)|그대로\s?(?:둘|두|할|갈|하|유지)|계속\s?(?:할(?!\s?만한)|하고|하려|갈)|유지(?:할|하고\s?싶|하려)|\bkeep\w*\b[^.!?]{0,24}\b(?:as (?:is|they are|it is)|the same|going)\b|(?:don'?t|not|won'?t|rather not|no need to) (?:want to |need to )?(?:change|swap|drop|replace|remove|cut|take out)|自分で(?:でき|やれ|やり)|は大丈夫|このまま|そのまま|変えたくな|変えずに|(?:変え|替え|代え)なくて|(?:変え|替え|外さ|抜か|減らさ|入れ)ないで|保持|不变|不(?:用|需要|想|必|要)?换|(?:别|不要)(?:换|删|去掉|减|加)|不想换|继续(?:做|练)/i;
/** 바꿔 준 것 · 바꾼 뒤가 좋다는 말("지난번에 바꿔 주신 거 좋아요") — '별로 · 안 좋아요' 는 아니다 */
const LIKED = /(?:(?:바꿔|넣어|추가해|빼)\s?(?:주신|준|주셔서|줘서)|바꾼\s?(?:뒤|후|다음|거|게|덕)|바꿨더니|바꾸고\s?나(?:서|니))(?:(?!별로|안\s?좋|불편|재미\s?없)[^.!?]){0,20}(?:좋|재미\s?[있붙]|재밌|잘\s?(?:맞|되|돼)|편[하해한]|훨씬|감사|고마)|\b(?:swapp?(?:ed|ing)|chang(?:ed|ing)|switch(?:ed|ing)|replac(?:ed|ing)|add(?:ed|ing))\b[^.!?]{0,40}\b(?:work(?:ed|s) (?:great|well|better)|help(?:ed|s)|(?:feels?|felt|was|is) (?:so |much |way )?(?:great|good|better|amazing|perfect)|love|thanks?)\b|(?:変え|替え|入れ|追加し)て(?:もらって|いただいて|くれて)?(?:から|以来|よかった|ありがと)|(?:换|改|加)的[^。！？]{0,12}(?:好用|不错|喜欢|舒服|很好)|(?:换|改)(?:了|完|成)?[^。！？]{0,8}(?:以后|之后)[^。！？]{0,10}(?:好|喜欢|不错|舒服|轻松)|[很挺真]好用/i;
/** 둘을 견주는 물음("풀업이랑 랫풀다운 중에 뭐가 더 어려워요?") · 힘들지만 좋다는 말 — 바꾸고 싶다는 말이 같이 있으면 아니다 */
const COMPARE = /(?:뭐가|뭐는|어떤\s?게|어느\s?(?:게|쪽이|것이)|둘\s?중)\s?(?:에\s?)?(?:더|제일|가장|덜)|차이(?:가|는|점)?\s?(?:뭐|있|커|큰)|\bwhich (?:one )?(?:is|are|'?s|feels?) (?:\w+ )?(?:hard|easi|tough|better|best|more|less)|\b(?:hard|easi|tough|bett|heavi|strong|saf)\w*er than\b|difference between|どちら|どっち|違いは|(?:けど|でも|が、)好き|好きです(?!か)|哪个(?:更|比较|最)|区别|差别/i;
/** 무게를 얼마나 · 언제 올리는지 묻는 말 — 종목을 바꿔 달라는 말이 아니다 */
const HOW_HEAVY = /무게[를는은]?\s?(?:언제|얼마|몇)|\b(?:how (?:much|heavy)|(?:add|adding|increase|put on) (?:more )?weight|more weight (?:on|with)[^.!?]{2,40} than)\b|(?:重さ|重量)[はをが]?\s?(?:いつ|どれ|どの|何)|多重|加重(?![ァ-ヶ])/i; // 加重ディップス 처럼 뒤에 가타카나가 붙으면 일본어 종목 이름이다(중량 딥스)
const WANTS_SWAP = /말고|대신|바꾸|바꿔|바꿀|교체|대체|다른|딴|빼|넣|추가|\b(?:instead|swap\w*|switch\w*|replac\w*|alternative\w*|other|another|else|change|add)\b|代わ|かわり|変え|替え|別の|他の|ほか|以外|追加|入れ|换|代替|替代|除了|别的|其他|加|改/i;
/** 남의 이야기 — 내 루틴을 바꿀 말이 아니다 */
const SOMEONE = /(?:친구|남편|아내|와이프|신랑|여친|남친|엄마|아빠|어머니|아버지|부모님|동생|언니|누나|오빠|할머니|할아버지|딸|아들|애들|아이|동료|선배|후배)(?:가|이|는|은|한테|에게|께서|께|랑|이랑|네|분|들)|\bmy (?:friend|buddy|husband|wife|girlfriend|boyfriend|partner|mom|mum|dad|mother|father|parents|brother|sister|son|daughter|kids?|client|coworker|roommate|grandma|grandpa)s?\b|(?:友達|友人|夫|妻|旦那|主人|奥さん|嫁|彼女|彼氏|母|父|両親|弟|妹|兄|姉|息子|娘|子ども|子供|同僚|先輩|後輩)(?:さん)?(?:が|は|に|も|と|の)|(?:朋友|老公|老婆|女朋友|男朋友|对象|妈妈?|爸爸?|父母|弟弟|妹妹|哥哥|姐姐|儿子|女儿|孩子|同事|同学)/i;

/** 루틴 · 기록을 통째로 묻는 말. 앱이 내미는 칩('요즘 잘하고 있어?' · '오늘 운동 기록 어땠어?')도 여기 걸린다 */
const PLAN = /루틴|플랜|프로그램|분할|운동표|운동\s?(?:계획|구성|순서)|종목\s?(?:구성|추천)|(?:어떤|무슨)\s?(?:운동|종목)|(?:운동|종목|부위|거|걸|것|뭐)[^.!?]{0,8}추천|짜\s?[줘주준]|부족한\s?(?:부위|곳|데|게|거|점|운동)|(?:약한|빠진|모자란)\s?(?:부위|곳|데|게|거|운동)|균형|밸런스|기록\s?어[땠때]|잘\s?하고\s?있|정체|\b(?:routine|program(?:me)?|(?:my|workout|training) (?:plan|split)|workout log|doing well|weak (?:spots?|points?|parts?)|balanced?|plateau\w*|recommend\w*)\b|ルーティン|ルーチン|メニュー|プログラム|分割|トレーニング記録|うまくいって|バランス|停滞|おすすめ|(?:训练)?计划|课表|分化|训练记录|做得好|薄弱|平衡|瓶颈|平台期|推荐/i;
/** 바꿔 달라 · 넣어 달라고 시키는 말("그렇게 바꿔 주세요"). 마지막 말에서만 본다 */
const DO_IT = /(?:바꿔|바꾸어|교체해|넣어|추가해|빼)\s?(?:줘|주세요|주라|주실|주시|줄래|주면|달라)|\b(?:swap|switch|change|replace|add|put) (?:it|that|them|this|those)\b|(?:変えて|替えて|入れて|追加して|外して)(?:ください|下さい|ほしい|欲しい|もらえ|くれ|$|[。！!])|(?:换|加|改)(?:一下|掉|上|进去)?吧|帮我(?:换|加|改)/i;

/** 오늘 · 지금. '지금 제 루틴 · 지금까지' · '오늘부터 · 이번 주부터' 는 하루 이야기가 아니다. '힘이 남아요 · 다 끝냈어요' 는 오늘 조금 더 하겠다는 말이다 */
const ONCE = /오늘(?!\s?부터)|지금(?!\s?(?:까지|껏)|[^.!?]{0,8}(?:루틴|플랜|프로그램|분할|짠|주\s?\d))|방금|아까|이번(?!\s?(?:(?:주|달)\s?부터|루틴|플랜|프로그램|분할))|(?:힘|체력|기운)이?\s?남|끝났|끝냈|끝내고|다\s?했는데|\b(?:today|tonight|right now|just now|at the moment)\b|\bthis (?:time|morning|afternoon|evening|session|workout)\b|(?:energy|gas|strength) (?:left|in the tank)|(?:just finished|done with|finished) (?:my|the|today)|今日(?!から)|今(?!日|天|でも|だに|の?(?:ルーティン|ルーチン|メニュー|プラン)|の?ところ|週?から|[年後后]|まで)|さっき|今夜|今晩|余力|まだ(?:動け|でき|いけ|やれ|元気)|終わ(?:った|りました)(?:けど|んですが|のですが|ので|が|、)|今天(?!开始|起)|现在(?!的?(?:计划|训练|课表)|开始)|刚才|刚刚|今晚|这次|没练够|练完|还有(?:力气|劲|体力)/i;
/** 다른 하루 */
const OTHER = /내일(?!\s?부터)|모레|글피|주말(?!\s?마다)|[월화수목금토일]요일(?!\s?마다)|\btomorrow\b|weekend|\b(?:mon|tues|wednes|thurs|fri|satur|sun)days?\b|明日|あした|明後日|あさって|週末|[月火水木金土日]曜|明天|后天|周末|(?:周|星期|礼拜)[一二三四五六日天](?![次回个天])/i;
/** 며칠의 사정 · 잠깐 못 쓰는 기구 · 이번 한 번만 */
const SPELL = /(?:오늘|지금|이번)(?:에)?\s?만(?!큼)|이번\s?주(?!\s?부터)|이번\s?한\s?번|하루만|한\s?번만|당분간|(?:잠시|잠깐|임시)(?!\s?(?:만\s?)?말고)|이따|여행|출장|호텔|숙소|휴가|명절|연휴|처가|시댁|본가|친정|고향|친구네|일일권|회식|이사(?=\s|하|를|가|때)|시험\s?(?:기간|공부|때)|공휴일|생일|결혼식|약속|모임|장례|제사|김장|야유회|워크숍|예비군|파견|입원|면접|마감|방학|휴무|쉬는\s?날|문\s?(?:을\s?)?닫|단축|비가?\s?(?:와|오|많)|눈이?\s?(?:와|오|많)|못\s?(?:가|갈|갔|나가)(?![다르])|못\s?(?:할|갈|올)\s?(?:것|거|듯)|(?:다른|딴)\s?(?:헬스장|체육관|짐|데서|곳)|고장|공사|수리\s?중|점검\s?(?:중|한다|이래|이라|하느라)|휴관|망가졌|망가져\s?있|망가진|부서졌|부서져\s?있|부서진|this week(?! on)|(?:this|just) once|for now|just (?:for )?(?:today|tonight)|\b(?:only|just)\b[^.!?]{0,30}\b(?:this (?:session|workout|time)|today|tonight)\b|later (?:today|tonight)|\btravel\w*|\btrip\b|\bhotel\b|vacation|holidays?|out of town|day pass|(?:another|different) gym|my (?:parents|folks|in-?laws)|\bbroken\b|out of order|under (?:repair|construction|maintenance)|今週(?!から)|(?:今日|今回|一回|一度)だけ|(?:^|[^の])あとで|このあと|でかけ|こども|いそが|ようじ|よてい|しごと|がっこう|しばらく|当分|とりあえず|旅行|出張|ホテル|実家|帰省|(?:別|違う|他)の?ジム|故障|壊れ|工事|修理|点検|休館|这周(?!开始)|这星期|就(?:今天|这次|这一次)|暂时|待会|等下|旅行|旅游|出差|酒店|老家|回家|度假|(?:别的|其他|另一家)健身房|坏了|维修|施工|检修|停业/i;
/** 늘 그런 요일("월요일마다 · every Monday · 毎週月曜 · 每周一")은 하루 사정이 아니다 */
const WEEKLY = /\bevery \w+day\b|\bon (?:mon|tues|wednes|thurs|fri|satur|sun)days\b|毎週[月火水木金土日]曜日?|每(?:个)?(?:周|星期|礼拜)[一二三四五六日天]/gi;

/** '오늘도 자리가 없네요, 한 달 내내 이래요' — 오늘 하루가 아니라 늘 그렇다는 말이다. 둘이 같이 있을 때만 '오늘도' 를 지운다 */
const AGAIN = /오늘도|\b(?:again today|today (?:again|too))\b|今日(?:も|もまた)|今天(?:又|也|还是)/gi;
const ALWAYS = /매번|맨날|만날|(?:^|[^오])늘\s|항상|언제나|내내|(?:하는|할|올|갈)\s?때마다|몇\s?(?:주|달|번)째|\d+\s?(?:주|달|번)째|\b(?:every (?:time|week|single|day)|always|all (?:month|week)|for (?:weeks|months))\b|いつも|毎回|毎週|毎日|ずっと|何週|每次|每天|天天|总是|老是|一直|整个月/i;

/** 다음부터. '무릎이 앞으로 나가요' 는 방향이고, '벤치 다음에 풀업인데' 는 순서다 */
const LATER = /다음\s?(?:부터|번|주|달|날)|(?:^|[은는을를도,.!?]\s?)다음에(?!\s?(?:뭐|뭘|무엇|할|하|어떤|[가-힣]+인데))|앞으로(?!\s?(?:(?:너무|자꾸|계속|좀|많이)\s?)?(?:나[가오와]|쏠|쏟|말[려리]|굽|숙|기[울우]|밀|넘어|빠))|이제부터|\b(?:next (?:time|week|workout|session)|from now on|going forward)\b|次(?:から|回)|今後|これから(?:は|も|ずっと)|来週|下次|(?:^|[，。,!？?\s]|我|想|打算)以后|今后|下周/i;
const ALSO = /[가-힣]도\s?(?:(?:좀|조금|같이|더|살짝|약간|함께|한번)\s?){0,2}(?:하고|하면|할|해\s?(?:보|주|야)|넣|추가|시키)|(?:^|[^다가-힣]|좀|조금)\s?더\s?(?:하고|할|해도)|추가로|\b(?:also|as well|on top|extra|some more)\b|\btoo\s*(?:[?.!,]|$)|も(?:少し|ちょっと|一緒に|軽く)?(?:や|し|入れ|鍛)|ついでに|もう少し|也(?:想|要|可以|练|做|加)|顺便|再(?:练|加|做|来)/i;
/** 'も' 가 '~도' 가 아닌 말: もし(만약) · いつも(늘) */
const NOT_MO = /(?:^|[、。,.!?！？\s])もし(?!も?[たてま])|いつも/g;

/**
 * 관절 · 척추 이야기. 자세를 묻는 말("무릎이 앞으로 나가요")이어도 종목을 바꾸는 버튼이 맞는 답은 아니라 가리지 않는다.
 * 종목 · 기구 이름(니레이즈 · 손목 스트랩 · hip thrust)과 몸매 이야기(골반 넓히기 · 허리 라인)는 뺀다.
 */
const JOINT = new RegExp([
  '무릎(?!\\s?(?:푸[시쉬]업|대고|꿇고))|손목(?!\\s?(?:컬|스트랩|보호대|운동))|발목|팔꿈치|고관절|사타구니|서혜부|척추(?!\\s?기립)|꼬리뼈|관절|인대|힘줄|아킬레스|정강이',
  '골반(?!\\s?(?:을|이|도|좀)?\\s?(?:(?:더|좀)\\s?)?(?:넓|키|라인|만들|운동|작|좁))',
  '허리(?!\\s?(?:에\\s?비[해하]|보다|라인|둘레|사이즈|살|통|벨트|군살|운동|(?:[가를도은는]\\s?)?(?:더\\s?)?(?:얇|가늘|잘록|들어)))|(?:^|[\\s,.!?])목(?=이|은|도|에|뒤|\\s|$)',
  '\\b(?:knees?(?! (?:raises?|push-?ups?|tucks?))|wrists?(?! (?:curls?|straps?|wraps?|rollers?))|elbows?|ankles?|groin|(?:lower|low) back|spine|tailbone|joints?|tendons?|ligaments?|achilles|shins?)\\b',
  '\\bhips?\\b(?! (?:thrusts?|hinges?|abduct\\w*|adduct\\w*|bridges?|dips?|machines?))|\\bneck\\b(?! (?:curls?|extensions?|press\\w*))',
  '膝|ひざ|手首|足首|肘|ひじ|股関節|腰(?!回り|まわり|围|线|带)|(?:^|[^手足乳])首(?![先选次要都页届])|関節|靭帯|アキレス|背骨',
  '手腕(?!弯举)|手肘|脚踝|脚腕|髋(?!外展|内收)|脖子|颈椎|关节|韧带|跟腱|脊[柱椎]',
].join('|'), 'i');
const MUSCLE = '(?:어깨|등|가슴|팔|이두|삼두|엉덩이|둔근|종아리|허벅지|앞벅지|뒷벅지|햄스트링|복근|승모근?|광배근?|전완근?|근육)';
/** 키우는 근육이 '~가 · ~은' 으로 나오면 상태 이야기다("어깨가 영 시원찮아요"). 약하다 · 작다 · 자극이 없다는 말만 괜찮다 */
const STATE: readonly (readonly [RegExp, RegExp])[] = [
  [new RegExp(`${MUSCLE}(?:이(?!나|랑|라|면|든)|가|은|는|쪽이|쪽은)\\s?`, 'g'),
    /^(?:아예\s?|하나도\s?|전혀\s?)?없(?:네|는데|어요|더라|습니)|^(?![^.!?]{0,14}?(?:이상(?!하게\s?안|향)|시원찮|말썽|삐걱|묘하|불편|뻐근))[^.!?]{0,14}?(?:비어\s?보|이쑤시개|젓가락|약|작[아은]|좁|부족|빈약|모자|안\s?(?:커|크|자라|늘|붙)|안\s?나[와오]|안\s?생|덜\s?(?:자|크|커|발달|먹|나)|얇|가늘|짧|길어|처[져진졌]|납작|밋밋|뒤처|뒤떨|부실|커지|커졌|넓|두꺼|두껍|자극|안\s?먹|잘\s?먹|고민|콤플렉스|욕심|목표|싶|언제|뭐(?!랄)|몇\s?(?:종목|번|세트|개|일)|없는\s?날|따로|안\s?하|해야|넣|추가|빼|빠져|빠졌|운동|키우|키워)/],
  [/\b(?:my|the) (?:(?:upper|mid|front|rear) )?(?:back|shoulders|chest|pecs|lats|traps|arms|biceps|triceps|legs|quads|hamstrings|glutes|calves|abs)\b(?:'(?:s|re))?\s?/gi,
    /^(?!(?:is|are|was|were|has|have|had|feels?|felt|gets?|got|keeps?|kept|still|not|been|acting|seems?|kinda|kind of|a bit|a little|hates?|won'?t|can'?t|starts?|started|(?:is|are)n'?t)\b)|^[^.!?]{0,36}?\b(?:small\w*|weak\w*|narrow\w*|lag\w*|behind|flat|skinny|thin|tiny|puny|stubborn|undertrained|not growing|never grow\w*|(?:isn'?t|aren'?t|won'?t) grow\w*|bigger|wider|stronger|growing|feel (?:it|anything|nothing))\b/i],
  // 한쪽만 말하면("my shoulder · my left arm") 거의 언제나 그 몸이 이상하다는 말이다
  [/\b(?:(?:my|the) )?(?:(?:left|right) )?(?:shoulder|calf|hamstring|quad|glute|bicep|tricep|pec|lat|trap)\b(?:'s)?(?![- ](?:moves?|movements?|isolation|finishers?|press\w*|pull\w*|push\w*|days?|workouts?|work|routine|exercises?|training|curls?|raises?|muscles?|size|width|development|dominant|focus\w*|activation|machine|bridges?|kickbacks?|extensions?|dips?|deck|fl(?:y|ye|ies|yes)|ham|bar))\s?/gi,
    /^[^.!?]{0,36}?\b(?:small\w*|weak\w*|narrow\w*|lag\w*|behind|flat|skinny|thin|bigger|growing)\b/i],
  [/\b(?:my|the) (?:left|right|other) (?:arm|leg|side|hand|foot|forearm|hip)\b\s?/gi, /^[^.!?]{0,30}?\b(?:smaller|weaker|thinner|skinnier|narrower|lag\w*|behind|bigger|growing)\b/i],
  [/(?:肩|背中|胸|腕|もも(?:裏|前)?|太もも|お尻|ハム(?:スト)?|ふくらはぎ|二頭|三頭|僧帽筋|広背筋)(?:が|は)/g,
    /^[^。！？]{0,10}?(?:弱|小さ|狭|薄|細|太[くい]|足り|育|増え|成長|大きく|広く|発達|垂れ|効|いつ(?!も|の)|何|どう(?!も)|ほし|欲し|やって)/],
  [/(?:肩膀?|后背|背部?|胸部?|大腿|小腿|腿部?|手臂|胳膊|臀部?)(?=有点|有些|怪|卡|不|好像|一直|老是|总是|感觉|发|很|太|也)/g,
    /^[^。！？，]{0,8}?(?:窄|小|弱|薄|细|瘦|厚|不够|不明显|练不|想练|要练|没感觉|不发达|落后|大一?点|宽)/],
];
/**
 * '등은 걍 기구로 · 삼두는 로프 없이 · 三頭はディップス派' — 부위를 앞세우고(은 · 는 · は) **바로 뒤에** 무엇으로 할지 말하는 것은 상태가 아니라 부탁이다.
 * 사이에 다른 말이 끼면('어깨는 후들거려서 다른 걸로') 까닭이 몸일 수 있으니 풀어 주지 않는다. 그 부탁 뒤에 이상하다는 말 · 어떻게 하면 그렇다는 말이 와도 마찬가지다.
 * 넓게 풀었더니 증상을 넣은 2,256줄 가운데 1,441줄이 새어 나갔다(12/28)
 */
const LEAD = /(?:은|는|は)\s*$/;
const ABOUT = new RegExp([
  '^(?![^.!?]{0,40}(?:이상|시원찮|말썽|삐걱|묘하|소리|느낌|(?:들|잡|밀|기|하|쓰|앉|리|펴)면|때마다|(?:할|들|밀|쓸|릴)\\s?때|나면|해도|바꿔도|(?:들어|잡아|당겨|밀어|써|매달려|앉아|누워|돌려|올려|내려|닿아)도|뚝|덜컥))'
    + '(?:(?:이제|걍|그냥|차라리|좀|앞으로는?|다음부턴?|다음부터는?|그럼|일단|아예|혹시|보통|주로|계속|따로)\\s?){0,4}'
    + '(?:(?:다른|딴)\\s?(?:거|걸|것|운동|종목)|[뭘뭐]로|뭘\\s?[하해]|(?:무슨|어떤)\\s?(?:운동|종목|거|걸|것)'
    + '|(?:기구|머신|맨몸|케이블|덤벨|바벨|로프|밴드|프리웨이트|스미스)\\s?(?:으로|로|만|위주|말고|대신|없이|쪽|운동|종목|[이가]\\s?(?:(?:더|제일|훨씬)\\s?)?(?:좋|낫|나을|편|속편|맞|재밌|재미|쉬))|(?:앉아|서|누워|엎드려|매달려)서\\s?(?:하는|미는|당기는))',
  '^(?![^。！？]{0,24}(?:おかし|変な|違和|時|とき|たび|すると|やると|ても(?![らい])))(?:もう|これからは|今後は|次から|やっぱり|普通に|とりあえず)?'
    + '(?:(?:別|他|ほか|違う)の?(?:種目|やつ|メニュー|もの|ので|のに|のが|のを)|何(?:に|が|を)(?:し|いい|やれ|すれ|やる)'
    + '|[ァ-ヴー]{3,16}(?:派|で(?:固定|いい|お願い|いき|行)|に(?:変|替|した|して|統一)|が(?:いい|好き|楽)))',
].join('|'));
/** 몸 · 컨디션이 이상하다는 말, 그 근육 때문에 · 그 근육에 부담이 간다는 말 */
const BODY = new RegExp([
  '(?:몸|컨디션)(?:이|은|도|가)?\\s?(?:(?:좀|영|너무|많이|계속|요즘)\\s?){0,2}(?:이상|별로|무거|처[져지]|꽝|최악|그[래렇]|나쁘|나빠)',
  `${MUSCLE}\\s?(?:때문|(?:쪽)?에\\s?(?:무리|부담|힘이?\\s?안|뭔가)|에서\\s?(?:[가-힣]{1,12}\\s?){0,3}(?:소리|뚝|딱|뿌드득|우두둑))|(?:손가락|손끝|손발|발끝|발바닥|눈앞|귀에서|머리가)`,
  '\\b(?:tingl\\w*|pins and needles|zaps?|jolts?|electric\\w*|see(?:ing)? (?:stars|spots)|ears? (?:ring\\w*|pop\\w*)|(?:my )?(?:fingers?|toes?|vision|head) (?:go(?:es)?|gets?|feels?|is|are)\\b)',
  // 그걸 하고 나면 힘 · 기운이 없다("힘이 없어서 풀업이 안 돼요" 는 근력 이야기다)
  // 한쪽만 — 힘 · 자극이 한쪽에만 온다('한쪽씩 하는 운동' 은 아니다)
  '(?:왼|오른|한)\\s?(?:쪽|팔|손|다리)(?:에)?만\\s?(?:[가-힣]+\\s?){0,2}(?:힘|자극|먼저|아|뻐|당|땡|굵|지[치쳐])|\\bmy (?:left|right|weak(?:er)?) side\\b|\\b(?:one|left|right) side (?:only|gives|does|takes|feels|gets)\\b',
  '(?:하면|하고\\s?나(?:면|서|니)|할\\s?때(?:마다)?|하다가?)[^.!?]{0,8}(?:힘|기운)이?\\s?(?:[가-힣]+\\s?){0,2}(?:없|빠지|빠져|풀리|풀려|안\\s?나)',
  "\\b(?:i|i'?m|me) (?:\\w+ )?feel(?:ing)? (?:so |really |very |a bit |kinda |super )?(?:sick|dead|off|faint|shaky|woozy|queasy|weird|funny|ill|bad|terrible|awful)\\b",
  '(?:体|カラダ)が(?:変|重|おかし)|身体(?:有点|很|好)?(?:怪|重|累|不对)',
  // 히라가나로만 적으면 한자를 세는 쪽(coachLead)이 못 본다. '鍛えていたい · いただく' 는 아니다
  'くらくら|ふらふら|ふらつ|ぐるぐる|ずきずき|ずきっ|がつ(?:る|っ|り)|つりそう|つります|むく(?:む|み|ん)|しびれ|だる[いくさ]|[がもはに]いた(?:い|く|み|む)|はきけ|きもち(?:が)?わる|むかむか|ねむ[いくた]|ねぶそ|かぜ(?:を|が|で|ぎみ|っぽ)|ねつ(?:が|っぽ)|おなかが(?:いた|くだ|ごろ|はる)|あたまが|どうき|いきが(?:あ|き|く)|ちからが[はぬ]|つかれ(?:て|た|が)',
  '(?:腿|手|脚|胳膊|手臂|身体|人)(?:会|就|都|老|总是?|一直|有点|好|很)?(?:抖|抽|麻|软|酸|疼|痛|肿)|困(?![难惑])|抽筋|犯困|头昏|想吐|恶心',
  // 다친 얼굴 · 아픈 얼굴 그림
  '🤕|🤒|😵|🤢|🤮|🤧|😷|🥴|🩹|🩼|🦴|🏥|🚑|💊|🩸',
].join('|'), 'i');
/** 몸 이야기가 아닌 말 — 보기 전에 지운다 */
const NOT_BODY = /\b(?:back|legs?|chest|arms?|shoulders?|push|pull|upper|lower) (?:days?|workouts?|routine|exercises?|session)\b|\b(?:wider|bigger|rounder|fuller) hips?\b|\b(?:multi|single|compound)-?\s?joint\b|\bhigh knees\b|\bknee strikes?\b|\bknee-?ups?\b|\bknee-to-elbow\b|\bhip (?:lifts?|dips?)\b|\bshoulder taps?\b|膝つき|提膝碰肘|提膝|膝击|屈膝礼|抱膝跳|[顶转]髋|무릎\s?(?:다이아몬드\s?)?(?:푸시업|플랭크)|발끝\s?탭|(?:어깨|등|가슴|팔|하체|상체)\s?(?:운동|날|데이|종목)|(?:다|단|단일|복합)\s?관절|[多単单](?:関節|关节)/gi;

/**
 * 관절 이름으로 근육이 붙는 자리나 굵기를 말할 때("무릎 위에 물방울 같은 근육" · "목이라도 굵어야" · "elbow room"). 보기 전에 지운다.
 * 여기에는 아픈 뜻이 될 수 없는 꼴만 넣는다. 'AI 가 바꾸고 싶다고 읽었으면 관절 이름은 봐주자' 는 해 봤더니
 * 증상 문장 4,024개 중 1,691개가 샜다(12-28). 막을 말을 모으는 것으로는 못 막는다
 */
const LOOKS = new RegExp([
  '무릎\\s?(?:바로\\s?)?위(?:에|의|쪽에?)?\\s?(?:있는\\s?|붙은\\s?)?(?:물방울|눈물|티어드롭|근육|볼록)',
  '허리\\s?(?:양\\s?옆|양쪽|옆|뒤)(?:에|의|으로)?\\s?(?:서는\\s?|있는\\s?)?(?:두\\s?줄|기둥|근육|기립근)',
  '목(?:을|이|도|만|이라도)?\\s?(?:좀\\s?|더\\s?)?(?:굵|두껍|두꺼|키우|키워)|목(?:이랑|하고)\\s?(?:승모|어깨|등)\\s?(?:쪽|운동)?도?\\s?(?:넣|키우|추가|운동)',
  '\\belbow room\\b|\\b(?:thick(?:er)?|big(?:ger)?|wide(?:r)?) neck\\b|\\bneck (?:size|day|training|work)\\b|\\b(?:muscles?|teardrops?) (?:just )?above (?:the|my) knees?\\b',
  '膝の?上の(?:筋肉|ティアドロップ)|首(?:を|も)(?:太く|鍛え)|膝盖上(?:面|方|边)的?(?:肌肉|水滴)|(?:练|把)?脖子(?:练粗|变粗)',
].join('|'), 'gi');

/** 관절이나 몸 상태 이야기인가. 이런 말에 준 답에는 버튼을 띄우지 않는다(하루 아픈 것은 '운동 조절' 이 오늘만 바꾼다) */
export function jointTalk(text: string): boolean {
  // 지우지 않고 근육 이름으로 바꾼다 — "무릎 위 근육이 당겨서" 는 근육이 당긴다는 말로 남아야 한다(12/28 재검수)
  const s = text.replace(LOOKS, (m) => (/[가-힣]/.test(m) ? ' 근육' : /[a-z]/i.test(m) ? ' my quads' : /[ぁ-ん]/.test(m) ? '太もも' : '大腿')).replace(NOT_BODY, ' ');
  return JOINT.test(s) || BODY.test(s) || STATE.some(([who, fine]) => [...s.matchAll(who)].some((m) => { const rest = s.slice(m.index! + m[0].length); return !fine.test(rest) && !(LEAD.test(m[0]) && ABOUT.test(rest)); }));
}

/** 그걸 하면 · 할 때마다 · 하고 나서 — 뒤에 몸 이야기가 오는 꼴 */
const WHEN = /하면(?!\s?(?:안\s?)?(?:돼|되|될|좋))|할\s?때|하다가?\s|하고\s?나(?:면|서|니)|(?:한|난)\s?(?:뒤|후)|\b(?:when(?:ever)?|every time|each time|halfway through|after)\b|\bmakes? (?:me|my)\b|\bsends? (?:a|me)\b|(?:する|やる)と|のあと|後に|中に|たびに|(?:プレス|カール|スクワット|スラスト|懸垂|ロウ|リフト)で(?![きす])|(?:^|[^练])一(?:做|练)(?!一)|的时候|每次|^做/i;

/** 갈래마다 그 종목들의 부위 */
let kinParts: Set<string>[] | null = null;
const partsOfKin = (i: number): Set<string> => (kinParts ??= KIN.map(([what]) => new Set(ALL_EX.filter((e) => what.test(`${e.part} ${e.n}`)).map((e) => e.part))))[i];

const flat = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s*[(（][^)）]*[)）]/g, '').replace(/[\s\-‐‑–.!?,，、。'’]/g, '');

/** 종목 · 부위 · 루틴을 부르는 말과 바꾸고 싶다 · 안 된다는 말 — 지우고 남는 것을 본다(뒤에 붙은 조사 · 끝맺음까지) */
const src = (list: readonly RegExp[]): string => list.map((r) => r.source).join('|');
const TOPIC = new RegExp(`(?:${src([...KIN.map(([, say]) => say), ...Object.values(PART), UPPER, PLAN])})[가-힣]*`, 'gi');
const WISH = new RegExp(`(?:${src([TROUBLE, SWITCH, GROW, STUCK, DO_IT])})[가-힣]*`, 'gi');
interface ExNames { all: RegExp; words: ReadonlySet<string> }
/** 종목 이름들과 그 낱말('로프' · 'seated') — 화면 언어가 바뀌면 다시 만든다 */
let namesOf: { key: string; v: ExNames } | null = null;
function exNames(show: (ko: string) => string): ExNames {
  const key = show('바벨 스쿼트');
  if (namesOf?.key !== key) {
    const full = [...new Set(ALL_EX.flatMap((e) => [e.n, show(e.n)]).map((n) => n.replace(/\s*[(（][^)）]*[)）]/g, '').toLowerCase()))].filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
    const all = new RegExp(`(?:${full.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})[가-힣s]*`, 'gi');
    namesOf = { key, v: { all, words: new Set(full.flatMap((n) => n.split(/[\s\-]+/))) } };
  }
  return namesOf.v;
}
/** 그림글자 — 낱말에 붙으면 아는 말도 모르는 말이 된다("넣어 주세요🍑"). 아픈 얼굴은 BODY 가 먼저 본다 */
const PICTURE = /[\ud83c-\ud83e][\udc00-\udfff]|[\u2600-\u27bf\ufe0f\u200d]/g;
/** 그 말에 못 알아들은 것이 있나. 종목 · 부위 · 바꾸고 싶다는 말이 하나도 없으면 그것도 모르는 말이다 */
function strange(said: string, names: ExNames): boolean {
  const x = said.replace(PICTURE, ' ');
  const rest = x.replace(names.all, ' ').replace(TOPIC, ' ').replace(WISH, ' ');
  return rest === x || strangeWords(rest, names.words);
}

/** said: 회원이 한 말들(오래된 것부터, 마지막이 이 답의 질문). 마지막 세 마디만 본다. show: 화면 언어의 종목 이름 */
export function askTopic(said: readonly string[], show: (ko: string) => string): AskTopic {
  // '3 days in a row' 는 로우가 아니고, '大腿' 의 大 는 크다는 말이 아니다
  const last = said.slice(-3).map((x) => (ALWAYS.test(x) ? x.replace(AGAIN, ' ') : x).replace(/\bin a row\b/gi, ' ').replace(/大腿/g, '腿').replace(WEEKLY, ' '));
  const ask = last[last.length - 1] ?? '';
  const any = (re: RegExp) => last.some((x) => re.test(x));
  const words = last.map(flat);
  const partAnd = (id: string, re: RegExp) => {
    const part = exById(id)?.part ?? '';
    return last.some((x) => re.test(x) && (!!PART[part]?.test(x) || (UPPER_PARTS.test(part) && UPPER.test(x))));
  };
  /** 종목 이름을 대며 '무게가 안 올라요' · '더 늘리고 싶어요' 라고 한 것의 부위 */
  const pushed = (id: string) => {
    const part = exById(id)?.part ?? '';
    return last.some((x) => (GROW.test(x) || STUCK.test(x)) && KIN.some(([, say], i) => say.test(x) && partsOfKin(i).has(part)));
  };
  const own = (id: string) => { const e = exById(id); return e ? [e.n, show(e.n)].map((n) => flat(n).replace(/s$/, '')).filter((f) => f.length > 1) : []; };
  const kinOf = (id: string) => { const e = exById(id); return e ? KIN.filter(([what]) => what.test(`${e.part} ${e.n}`)) : []; };
  const says = (id: string, i: number) => own(id).some((f) => words[i].includes(f)) || kinOf(id).some(([, say]) => say.test(last[i]));
  const end = last.length - 1;
  const names = exNames(show);
  const odd = (x: string) => WHEN.test(x) && strange(x, names);
  /** 바꿔 달라는 말이 아니다 — 그대로 두겠다 · 바꾼 것이 좋다 · 무게를 언제 올리나 · 둘 중 무엇이 더 어떤가 */
  const keep = KEEP.test(ask) || LIKED.test(ask) || HOW_HEAVY.test(ask) || (COMPARE.test(ask) && !WANTS_SWAP.test(ask));
  return {
    odd: last.some(odd),
    strange: last.some((x, i) => !isAck(x) && !(i < end && isFood(x)) && strange(x, names)),
    keep, someone: any(SOMEONE),
    once: any(ONCE), away: any(OTHER) || any(SPELL) || keep, later: LATER.test(ask) || OTHER.test(ask), also: ALSO.test(ask.replace(NOT_MO, ' ')),
    plan: any(PLAN) || DO_IT.test(ask),
    // 그 종목을 말한 마디에 뜻이 같이 있거나, 앞에서 말하고 마지막에 "그럼 뭐로 바꿔요?" 라고 했거나
    named: (id) => last.some((x, i) => says(id, i) && (TROUBLE.test(x) || TROUBLE.test(ask))),
    wants: (id) => partAnd(id, GROW) || pushed(id),
    part: (id) => partAnd(id, /(?:)/),
    bored: (id) => partAnd(id, SWITCH),
  };
}
