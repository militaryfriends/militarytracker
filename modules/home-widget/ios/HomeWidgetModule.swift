import ExpoModulesCore
import Foundation
import WidgetKit

/// 홈 화면 · 잠금 화면 위젯에 보일 장면들을 앱 묶음 저장소에 적고 위젯을 다시 그리게 한다(12/31).
/// 그리는 쪽은 modules/workout-live/widget/HomeWidget.swift, 내용은 src/utils/widgetFrames.ts.
public class HomeWidgetModule: Module {
  /// plugins/withWorkoutLive.js 의 GROUP, HomeWidget.swift 의 group 과 같아야 한다
  private static let group = "group.com.militaryfriends.militarytracker"
  private static let key = "today"
  private static let kind = "MtToday"

  public func definition() -> ModuleDefinition {
    Name("MtHomeWidget")

    Function("set") { (json: String) in
      UserDefaults(suiteName: Self.group)?.set(json, forKey: Self.key)
      WidgetCenter.shared.reloadTimelines(ofKind: Self.kind)
    }

    Function("clear") {
      UserDefaults(suiteName: Self.group)?.removeObject(forKey: Self.key)
      WidgetCenter.shared.reloadTimelines(ofKind: Self.kind)
    }
  }
}
