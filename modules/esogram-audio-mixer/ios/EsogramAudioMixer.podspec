Pod::Spec.new do |s|
  s.name           = 'EsogramAudioMixer'
  s.version        = '1.0.0'
  s.summary        = 'Native audio composition for Esogram video exports'
  s.description    = 'Mixes an original video audio track with a selected soundtrack.'
  s.license        = { :type => 'MIT' }
  s.author         = 'Esogram'
  s.homepage       = 'https://github.com/davidelvisaghamomwan-a11y/esogram'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => 'https://github.com/davidelvisaghamomwan-a11y/esogram.git', :tag => s.version.to_s }
  s.source_files   = '**/*.{h,m,mm,swift}'
  s.dependency 'ExpoModulesCore'
  s.swift_version = '5.9'
end
