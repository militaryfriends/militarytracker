import SwiftUI
import WidgetKit

// 홈 화면 · 잠금 화면 위젯(12/31). 셈은 하지 않는다. 앱이 맡긴 장면(src/utils/widgetFrames.ts) 가운데 지금 것을 그린다.

private let group = "group.com.militaryfriends.militarytracker"
private let red = Color(red: 0xD1 / 255, green: 0x38 / 255, blue: 0x48 / 255)
private let black = Color(red: 0x09 / 255, green: 0x09 / 255, blue: 0x0A / 255)
private let dim = Color.white.opacity(0.62)
private let track = Color.white.opacity(0.14)

// MARK: - 내용

struct TodayFood: Codable {
  var label: String
  var num: String
  var over: Bool
  var pct: Double
  var protein: String
  var proteinPct: Double
}

struct TodayFrame: Codable {
  var at: Double
  /// go 할 운동 · done 끝냄 · rest 쉬어 가는 중 · none 루틴 없음
  var mode: String
  var label: String
  var title: String
  var sub: String
  /// 월~일. '0100100'
  var week: String
  var did: Int
  var goal: Int
  var food: TodayFood?
}

struct TodayWords: Codable {
  var week: String
  var dow: [String]
  var protein: String
}

struct TodayData: Codable {
  var words: TodayWords
  var frames: [TodayFrame]

  static func load() -> TodayData? {
    guard let s = UserDefaults(suiteName: group)?.string(forKey: "today") else { return nil }
    return try? JSONDecoder().decode(TodayData.self, from: Data(s.utf8))
  }
}

/// 앱이 아직 아무것도 맡기지 않았을 때 · 위젯 고르는 화면에서만 쓰는 글자. 나머지 글자는 전부 앱이 보낸다
private func say(_ ko: String, _ en: String, _ ja: String, _ zh: String) -> String {
  let l = Locale.preferredLanguages.first ?? "en"
  return l.hasPrefix("ko") ? ko : l.hasPrefix("ja") ? ja : l.hasPrefix("zh") ? zh : en
}

extension TodayData {
  static var sample: TodayData {
    TodayData(
      words: TodayWords(week: say("이번 주", "This week", "今週", "本周"),
                        dow: say("월화수목금토일", "MTWTFSS", "月火水木金土日", "一二三四五六日").map(String.init),
                        protein: say("단백질", "Protein", "タンパク質", "蛋白质")),
      frames: [TodayFrame(
        at: 0, mode: "go", label: say("오늘 운동", "Today", "今日の運動", "今日训练"),
        title: say("가슴 · 삼두", "Chest · Triceps", "胸 · 三頭", "胸 · 三头"),
        sub: say("6종목 · 약 45분", "6 exercises · 45 min", "6種目 · 約45分", "6个动作 · 约45分钟"),
        week: "1010000", did: 2, goal: 4,
        food: TodayFood(label: say("남은 칼로리", "Calories left", "残りカロリー", "剩余热量"), num: "1,240", over: false, pct: 0.46, protein: "78 / 140g", proteinPct: 0.56))])
  }
}

struct TodayEntry: TimelineEntry {
  let date: Date
  let frame: TodayFrame?
  let words: TodayWords?
  /// 월 = 0
  var today: Int { (Calendar.current.component(.weekday, from: date) + 5) % 7 }
}

struct TodayProvider: TimelineProvider {
  private func entry(_ d: TodayData?, _ at: Date) -> TodayEntry {
    let ms = at.timeIntervalSince1970 * 1000
    return TodayEntry(date: at, frame: d?.frames.last(where: { $0.at <= ms }) ?? d?.frames.first, words: d?.words)
  }

  func placeholder(in context: Context) -> TodayEntry { entry(.sample, Date()) }

  func getSnapshot(in context: Context, completion: @escaping (TodayEntry) -> Void) {
    completion(entry(TodayData.load() ?? (context.isPreview ? .sample : nil), Date()))
  }

  /// 앱이 정해 준 시각과 앞으로 보름의 자정(오늘 요일 표시가 옮겨 가게)
  func getTimeline(in context: Context, completion: @escaping (Timeline<TodayEntry>) -> Void) {
    let now = Date()
    guard let d = TodayData.load() else { return completion(Timeline(entries: [entry(nil, now)], policy: .never)) }
    var times = Set(d.frames.map { Date(timeIntervalSince1970: $0.at / 1000) }.filter { $0 > now })
    let start = Calendar.current.startOfDay(for: now)
    for i in 1...15 { if let t = Calendar.current.date(byAdding: .day, value: i, to: start) { times.insert(t) } }
    completion(Timeline(entries: [entry(d, now)] + times.sorted().map { entry(d, $0) }, policy: .atEnd))
  }
}

// MARK: - 조각

private struct WeekDots: View {
  let f: TodayFrame
  let today: Int
  var size: CGFloat = 7

  var body: some View {
    HStack(spacing: size * 0.62) {
      ForEach(Array(f.week.prefix(7).enumerated()), id: \.offset) { i, c in
        Circle()
          .fill(c == "1" ? Color.white : track)
          .overlay { if i == today && c != "1" { Circle().strokeBorder(Color.white.opacity(0.75), lineWidth: 1.3) } }
          .frame(width: size, height: size)
      }
    }
    .accessibilityHidden(true)
  }
}

/// 오른쪽 아래 둥근 표시 — 할 운동이 있으면 빨강, 끝냈으면 흰 체크
private struct Badge: View {
  let mode: String

  var body: some View {
    if mode == "go" || mode == "none" {
      Image(systemName: mode == "go" ? "play.fill" : "plus")
        .font(.system(size: 14, weight: .bold)).foregroundStyle(.white)
        .frame(width: 34, height: 34).background(red, in: Circle()).widgetAccentable()
    } else if mode == "done" {
      Image(systemName: "checkmark")
        .font(.system(size: 14, weight: .bold)).foregroundStyle(black)
        .frame(width: 34, height: 34).background(Color.white, in: Circle()).widgetAccentable()
    }
  }
}

private struct Workout: View {
  let e: TodayEntry
  let f: TodayFrame

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(spacing: 6) {
        Text(f.label).font(.system(size: 13, weight: .semibold)).foregroundStyle(dim).lineLimit(1).minimumScaleFactor(0.8)
        Spacer(minLength: 0)
        Image("mt_logo").resizable().scaledToFit().frame(width: 17, height: 17).accessibilityHidden(true)
      }
      Text(f.title)
        .font(.system(size: 22, weight: .bold)).foregroundStyle(.white)
        .lineLimit(2).minimumScaleFactor(0.72).padding(.top, 7)
      Text(f.sub)
        .font(.system(size: 12.5, weight: .medium)).foregroundStyle(dim)
        .lineLimit(2).minimumScaleFactor(0.85).padding(.top, 3)
      Spacer(minLength: 4)
      HStack(alignment: .bottom) {
        VStack(alignment: .leading, spacing: 6) {
          Text("\(f.did) / \(f.goal)").font(.system(size: 13, weight: .bold)).monospacedDigit().foregroundStyle(.white)
          WeekDots(f: f, today: e.today)
        }
        Spacer(minLength: 0)
        Badge(mode: f.mode)
      }
    }
    // 누르는 칸(Link) 안에서는 두 줄 글이 가운데로 모인다 — 왼쪽으로 못 박는다
    .multilineTextAlignment(.leading)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

private struct Food: View {
  let d: TodayFood
  let protein: String

  var body: some View {
    VStack(spacing: 7) {
      ZStack {
        Circle().stroke(track, lineWidth: 8)
        if d.pct > 0 {
          Circle().trim(from: 0, to: d.pct)
            .stroke(d.over ? red : Color.white, style: StrokeStyle(lineWidth: 8, lineCap: .round))
            .rotationEffect(.degrees(-90)).widgetAccentable()
        }
        VStack(spacing: 0) {
          Text(d.num).font(.system(size: 19, weight: .bold)).monospacedDigit().foregroundStyle(.white).lineLimit(1).minimumScaleFactor(0.6)
          Text("kcal").font(.system(size: 10, weight: .medium)).foregroundStyle(dim)
        }
        .padding(.horizontal, 10)
      }
      // 선이 원 밖으로 반(4) 나간다. 작은 아이폰(SE · mini)에서는 글을 뺀 나머지 높이만큼만 — 위로 삐져나오지 않게
      .padding(4).aspectRatio(1, contentMode: .fit).frame(maxWidth: 86, maxHeight: 86)
      VStack(spacing: 5) {
        Text(d.label).font(.system(size: 12, weight: .semibold)).foregroundStyle(dim).lineLimit(1).minimumScaleFactor(0.75)
        HStack(spacing: 6) {
          Text(protein).foregroundStyle(dim)
          Spacer(minLength: 0)
          Text(d.protein).monospacedDigit().foregroundStyle(.white)
        }
        .font(.system(size: 11.5, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.7)
        GeometryReader { g in
          ZStack(alignment: .leading) {
            Capsule().fill(track)
            Capsule().fill(Color.white).frame(width: max(d.proteinPct > 0 ? 5 : 0, g.size.width * d.proteinPct))
          }
        }
        .frame(height: 5)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
  }
}

/// 식단 칸이 없을 때 — 이번 주를 크게
private struct Week: View {
  let e: TodayEntry
  let f: TodayFrame
  let w: TodayWords

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(w.week).font(.system(size: 13, weight: .semibold)).foregroundStyle(dim)
      HStack(alignment: .firstTextBaseline, spacing: 4) {
        Text("\(f.did)").font(.system(size: 34, weight: .bold)).foregroundStyle(.white)
        Text("/ \(f.goal)").font(.system(size: 17, weight: .semibold)).foregroundStyle(dim)
      }
      .monospacedDigit().padding(.top, 4)
      Spacer(minLength: 4)
      HStack(spacing: 0) {
        ForEach(Array(f.week.prefix(7).enumerated()), id: \.offset) { i, c in
          VStack(spacing: 5) {
            Circle().fill(c == "1" ? Color.white : track).frame(width: 13, height: 13)
              .overlay { if i == e.today && c != "1" { Circle().strokeBorder(Color.white.opacity(0.75), lineWidth: 1.5) } }
            Text(i < w.dow.count ? w.dow[i] : "").font(.system(size: 10, weight: .semibold)).foregroundStyle(i == e.today ? .white : dim).lineLimit(1).minimumScaleFactor(0.6)
          }
          .frame(maxWidth: .infinity)
        }
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
  }
}

private struct Hello: View {
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      Image("mt_logo").resizable().scaledToFit().frame(width: 24, height: 24)
      Text(say("앱을 열면 오늘 운동이 여기에 보여요", "Open the app to see today's workout here", "アプリを開くと、今日の運動がここに表示されます", "打开应用，今日训练会显示在这里"))
        .font(.system(size: 14, weight: .semibold)).foregroundStyle(.white).minimumScaleFactor(0.8)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }
}

// MARK: - 위젯

struct TodayView: View {
  @Environment(\.widgetFamily) private var family
  let e: TodayEntry

  var body: some View {
    switch family {
    case .accessoryCircular: circle
    case .accessoryRectangular: rectangle
    case .accessoryInline: inline
    case .systemMedium: medium
    default: small
    }
  }

  private var small: some View {
    Group { if let f = e.frame { Workout(e: e, f: f) } else { Hello() } }
      .dynamicTypeSize(...DynamicTypeSize.xLarge)
      .widgetURL(URL(string: "militarytracker://tabs/home"))
  }

  private var medium: some View {
    Group {
      if let f = e.frame, let w = e.words {
        HStack(spacing: 16) {
          Link(destination: URL(string: "militarytracker://tabs/home")!) { Workout(e: e, f: f) }
          Rectangle().fill(track).frame(width: 1)
          if let d = f.food {
            Link(destination: URL(string: "militarytracker://tabs/diet")!) { Food(d: d, protein: w.protein) }.frame(width: 118)
          } else {
            Link(destination: URL(string: "militarytracker://history")!) { Week(e: e, f: f, w: w) }
          }
        }
      } else {
        Hello()
      }
    }
    .dynamicTypeSize(...DynamicTypeSize.xLarge)
    .widgetURL(URL(string: "militarytracker://tabs/home"))
  }

  /// 잠금 화면 — 이번 주 횟수
  private var circle: some View {
    Group {
      if let f = e.frame {
        Gauge(value: Double(min(f.did, f.goal)), in: 0...Double(max(1, f.goal))) {
          Image(systemName: "dumbbell.fill")
        } currentValueLabel: {
          Text("\(f.did)/\(f.goal)").monospacedDigit()
        }
        .gaugeStyle(.accessoryCircularCapacity)
        .accessibilityLabel(Text("\(e.words?.week ?? "") \(f.did) / \(f.goal)"))
      } else {
        Image(systemName: "dumbbell.fill").font(.title2)
      }
    }
    .widgetURL(URL(string: "militarytracker://tabs/home"))
  }

  private var rectangle: some View {
    VStack(alignment: .leading, spacing: 1) {
      if let f = e.frame {
        HStack(spacing: 4) {
          Image(systemName: f.mode == "done" ? "checkmark.circle.fill" : "dumbbell.fill").font(.system(size: 11, weight: .bold))
          Text(f.label).font(.system(size: 13, weight: .semibold)).lineLimit(1)
        }
        .widgetAccentable()
        Text(f.title).font(.system(size: 16, weight: .bold)).lineLimit(1).minimumScaleFactor(0.75)
        Text(f.sub).font(.system(size: 13)).opacity(0.75).lineLimit(1).minimumScaleFactor(0.8)
      } else {
        Text(say("앱을 열면 오늘 운동이 보여요", "Open the app to see today's workout", "アプリを開くと今日の運動が出ます", "打开应用查看今日训练")).font(.system(size: 14, weight: .semibold)).lineLimit(2)
      }
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    .widgetURL(URL(string: "militarytracker://tabs/home"))
  }

  private var inline: some View {
    Label(e.frame.map { $0.mode == "go" || $0.mode == "none" ? $0.title : $0.label } ?? "Military Tracker", systemImage: e.frame?.mode == "done" ? "checkmark.circle.fill" : "dumbbell.fill")
      .widgetURL(URL(string: "militarytracker://tabs/home"))
  }
}

extension View {
  /// iOS 17 부터는 바탕을 따로 알려 줘야 하고(안 알려 주면 위젯이 안 그려진다), 여백도 시스템이 준다
  @ViewBuilder func widgetBox(_ lock: Bool) -> some View {
    if #available(iOS 17.0, *) {
      containerBackground(for: .widget) { if lock { Color.clear } else { black } }
    } else if lock {
      self
    } else {
      padding(16).background(black)
    }
  }
}

private struct TodayBox: View {
  @Environment(\.widgetFamily) private var family
  let e: TodayEntry
  var body: some View { TodayView(e: e).widgetBox(family != .systemSmall && family != .systemMedium) }
}

struct TodayWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "MtToday", provider: TodayProvider()) { TodayBox(e: $0) }
      .configurationDisplayName(say("오늘 운동", "Today's workout", "今日の運動", "今日训练"))
      .description(say("오늘 할 운동과 이번 주 횟수, 남은 칼로리를 한눈에 봐요.", "Today's workout, this week's progress and calories left at a glance.", "今日の運動と今週の回数、残りカロリーをひと目で。", "一眼看到今日训练、本周次数和剩余热量。"))
      .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
  }
}
