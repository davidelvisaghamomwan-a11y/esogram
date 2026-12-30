require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'EsogramFaceAr'
  s.version        = package['version']
  s.summary        = 'Native Face AR detection module for Esogram'
  s.description    = 'Google ML Kit face detection module for Esogram'
  s.license        = 'MIT'
  s.author         = 'Esogram'
  s.homepage       = 'https://esogram.com'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'GoogleMLKit/FaceDetection'
  s.source_files   = '**/*.{h,m,mm,swift,hpp,cpp}'
end
