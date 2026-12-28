import ActivityKit
import ExpoModulesCore
import Foundation

/// 아이폰 잠금 화면 · 다이내믹 아일랜드의 스톱워치(12/28 대표: "상단바 알림, 잠금화면 상태바 등 전부 그리고 고급스럽게 해줘. 안드로이드 ios 전부").
/// 숫자는 iOS 가 센다. 휴식이 끝나는 시각을 '낡는 때'(staleDate)로 맡겨 두면, 앱이 멈춰 있어도 그 순간 위젯이 '3세트 차례'로 바꿔 그린다.
public class WorkoutLiveModule: Module {
  /// 이번 운동에서 한 번 띄웠는가. 띄웠는데 없어졌으면 회원이 밀어 지운 것이라 다시 띄우지 않는다
  private var started = false
  /// 끝내라고 한 것들. 다 사라지기 전에 다시 띄우면 옛 것을 잡지 않게
  private var ending = Set<String>()
  /// 고치기 · 끝내기는 부른 차례대로
  private var tail: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("MtWorkoutLive")

    /// 띄우거나 고친다. 떠 있으면 true
    Function("show") { (json: String) -> Bool in
      guard #available(iOS 16.2, *) else { return false }
      let state = try JSONDecoder().decode(WorkoutAttributes.ContentState.self, from: Data(json.utf8))
      let content = ActivityContent(state: state, staleDate: Self.stale(state))
      if let live = Activity<WorkoutAttributes>.activities.first(where: { !self.ending.contains($0.id) && ($0.activityState == .active || $0.activityState == .stale) }) {
        self.started = true
        self.enqueue { await live.update(content) }
        return true
      }
      // 새로 띄우기는 앱이 앞에 있을 때만 된다(iOS 규칙). 안 되면 아래에서 오류가 난다
      if self.started || !ActivityAuthorizationInfo().areActivitiesEnabled { return false }
      _ = try Activity.request(attributes: WorkoutAttributes(), content: content, pushType: nil)
      self.started = true
      return true
    }

    /// 운동을 끝냈다 · 지난번에 앱이 꺼지며 남은 것을 치운다
    Function("end") {
      self.started = false
      guard #available(iOS 16.2, *) else { return }
      let old = Activity<WorkoutAttributes>.activities
      if old.isEmpty { return }
      self.ending.formUnion(old.map { $0.id })
      self.enqueue { for a in old { await a.end(nil, dismissalPolicy: .immediate) } }
    }
  }

  private func enqueue(_ work: @escaping () async -> Void) {
    let before = tail
    tail = Task {
      await before?.value
      await work()
    }
  }

  /// 쉬는 중이면 끝나는 순간, 올라가는 시간은 한 시간 뒤(앱을 꺼 버린 뒤에도 계속 흐르지 않게)
  @available(iOS 16.2, *)
  private static func stale(_ s: WorkoutAttributes.ContentState) -> Date? {
    if s.mode == "rest" { return Date(timeIntervalSince1970: s.endsAt / 1000) }
    return s.since > 0 ? Date(timeIntervalSince1970: s.since / 1000 + 3600) : nil
  }
}
