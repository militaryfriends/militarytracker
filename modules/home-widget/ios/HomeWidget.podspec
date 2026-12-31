Pod::Spec.new do |s|
  s.name           = 'HomeWidget'
  s.version        = '1.0.0'
  s.summary        = 'Today widget data for the Home and Lock Screen'
  s.description    = 'Today widget data for the Home and Lock Screen'
  s.license        = 'UNLICENSED'
  s.author         = 'militaryfriends'
  s.homepage       = 'https://github.com/militaryfriends/militarytracker'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/militaryfriends/militarytracker' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,mm,swift}'
end
