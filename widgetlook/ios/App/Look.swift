import SwiftUI
import WidgetKit

@main struct LookApp: App {
  init() { DispatchQueue.main.async { Task { @MainActor in shoot() } } }
  var body: some Scene { WindowGroup { Color.black } }
}

@MainActor func shoot() {
  let dir = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
  let all = try! JSONDecoder().decode([String: TodayData].self, from: Data(contentsOf: Bundle.main.url(forResource: "data", withExtension: "json")!))
  func save(_ name: String, _ v: some View) {
    let r = ImageRenderer(content: v); r.scale = 3
    try! r.uiImage!.pngData()!.write(to: dir.appendingPathComponent(name + ".png"))
  }
  func home(_ e: TodayEntry, _ f: WidgetFamily, _ w: CGFloat, _ h: CGFloat) -> some View {
    TodayView(family: f, e: e).padding(16).frame(width: w, height: h)
      .background(Color(red: 9 / 255, green: 9 / 255, blue: 10 / 255)).clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
  }
  func lock(_ e: TodayEntry) -> some View {
    HStack(spacing: 14) {
      TodayView(family: .accessoryCircular, e: e).frame(width: 72, height: 72)
      TodayView(family: .accessoryRectangular, e: e).frame(width: 160, height: 72)
      TodayView(family: .accessoryInline, e: e).font(.system(size: 17, weight: .semibold))
    }
    .foregroundStyle(.white).padding(16).background(Color(white: 0.25)).environment(\.colorScheme, .dark)
  }
  for (k, d) in all {
    let e = TodayEntry(date: Date(), frame: d.frames.first, words: d.words)
    save(k + "_home", HStack(alignment: .top, spacing: 14) { home(e, .systemSmall, 158, 158); home(e, .systemMedium, 338, 158) }.padding(12).background(Color(white: 0.55)))
    save(k + "_tiny", HStack(alignment: .top, spacing: 14) { home(e, .systemSmall, 141, 141); home(e, .systemMedium, 292, 141) }.padding(12).background(Color(white: 0.55)))
    save(k + "_lock", lock(e))
  }
  let none = TodayEntry(date: Date(), frame: nil, words: nil)
  save("hello_home", HStack(spacing: 14) { home(none, .systemSmall, 158, 158); home(none, .systemMedium, 338, 158) }.padding(12).background(Color(white: 0.55)))
  save("hello_lock", lock(none))
  try! Data("ok".utf8).write(to: dir.appendingPathComponent("done.txt"))
}
