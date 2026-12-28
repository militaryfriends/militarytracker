import XCTest

final class Look: XCTestCase {
  let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  func snap(_ name: String) {
    let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
    a.name = name; a.lifetime = .keepAlways; add(a)
  }
  func lockButton() { XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton")) }
  func allow() { for t in ["Always Allow", "Allow"] { let b = board.buttons[t]; if b.exists { b.tap(); sleep(1); return } } }

  func look(_ name: String, _ env: [String: String], wait: UInt32 = 0) {
    let app = XCUIApplication()
    app.launchEnvironment = env
    app.launch(); sleep(2)
    XCUIDevice.shared.press(.home); sleep(2 + wait)
    snap(name + "_1home")
    if wait == 0 {
      board.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.03)).press(forDuration: 1.2); sleep(1)
      snap(name + "_2island")
      XCUIDevice.shared.press(.home); sleep(1)
    }
    lockButton(); sleep(2); lockButton(); sleep(2)
    allow()
    snap(name + "_3lock")
    XCUIDevice.shared.press(.home); sleep(1)
  }

  func testLook() {
    look("rest", ["mode": "rest", "sec": "92"])
    look("doing", ["mode": "doing", "sec": "700"])
    let app = XCUIApplication()
    for (n, home) in [("staleA", true), ("staleB", false)] {
      app.launchEnvironment = ["mode": "rest", "sec": "25", "of": "60"]
      app.launch(); let t = Date(); sleep(2)
      XCUIDevice.shared.press(.home); sleep(1)
      if !home { lockButton(); sleep(2) }
      for after in [3.0, 15, 40, 75] {
        Thread.sleep(forTimeInterval: max(0, 25 + after - Date().timeIntervalSince(t)))
        if !home { lockButton(); sleep(1) }
        snap("\(n)_\(Int(after))")
        if !home { lockButton() }
      }
      if home { lockButton(); sleep(2) }
      lockButton(); sleep(2); snap(n + "_lock")
      XCUIDevice.shared.press(.home); sleep(1)
    }
    look("en", ["mode": "rest", "sec": "755", "of": "900", "lang": "en"])
  }
}
