#!/usr/bin/env ruby
# frozen_string_literal: true

require "optparse"
require "pathname"
require "yaml"

module PoruaTooling
  module_function

  ROOT = Pathname.new(__dir__).join("..").realpath

  REQUIRED_STACK_FILES = {
    "Dart / Flutter" => %w[
      pubspec.yaml
      lib/main.dart
      lib/services/polyglot_engine_service.dart
    ],
    "Rust Core Engine" => %w[
      rust_core/Cargo.toml
      rust_core/src/lib.rs
    ],
    "C++17 Native Ink Engine" => %w[
      native_cpp/porua_cpp_engine.hpp
      native_cpp/porua_cpp_engine.cpp
      android/app/src/main/cpp/CMakeLists.txt
      android/app/src/main/cpp/porua_cpp_jni.cpp
    ],
    "Kotlin Channel & Bridge" => %w[
      android/app/src/main/kotlin/com/porua/porua/MainActivity.kt
      android/app/src/main/kotlin/com/porua/porua/PoruaChannelContract.kt
      android/app/src/main/kotlin/com/porua/porua/PoruaCppBridge.kt
    ],
    "Swift iOS Channel" => %w[
      ios/Runner/AppDelegate.swift
    ],
    "Ruby Automation" => %w[
      Gemfile
      fastlane/Fastfile
      scripts/porua_tooling.rb
    ]
  }.freeze

  def load_pubspec(root = ROOT)
    YAML.safe_load(root.join("pubspec.yaml").read(encoding: "UTF-8"))
  end

  def audit_stack(root = ROOT)
    report = {}
    REQUIRED_STACK_FILES.each do |layer, rel_paths|
      present = rel_paths.select { |rel| root.join(rel).exist? }
      missing = rel_paths - present
      report[layer] = {
        present: present,
        missing: missing,
        ready: missing.empty?
      }
    end
    report
  end

  def extract_method_channel_contract(root = ROOT)
    kotlin_file = root.join("android/app/src/main/kotlin/com/porua/porua/PoruaChannelContract.kt")
    return [] unless kotlin_file.exist?

    kotlin_file.read(encoding: "UTF-8")
               .scan(/const val METHOD_(?!CHANNEL\b)\w+\s*=\s*"([^"]+)"/)
               .flatten
               .uniq
  end

  def print_audit(root = ROOT)
    pubspec = load_pubspec(root)
    puts "=== Porua Reader Polyglot Stack Audit ==="
    puts "App: #{pubspec['name']} v#{pubspec['version']}"
    puts "Dart SDK: #{pubspec.dig('environment', 'sdk')}"
    puts

    audit = audit_stack(root)
    audit.each do |layer, info|
      status = info[:ready] ? "[OK]" : "[INCOMPLETE]"
      puts "#{status} #{layer} (#{info[:present].size}/#{info[:present].size + info[:missing].size} files)"
      info[:missing].each { |m| puts "   - missing: #{m}" }
    end

    methods = extract_method_channel_contract(root)
    puts
    puts "Platform Channel Methods (#{methods.size}): #{methods.join(', ')}" unless methods.empty?

    all_ready = audit.values.all? { |v| v[:ready] }
    all_ready ? 0 : 1
  end
end

if __FILE__ == $PROGRAM_NAME
  mode = :audit
  OptionParser.new do |opts|
    opts.banner = "Usage: ruby scripts/porua_tooling.rb [--audit | --test]"
    opts.on("--audit", "Audit polyglot layers and channel contract") { mode = :audit }
    opts.on("--test", "Run Minitest suite for Ruby tooling") { mode = :test }
  end.parse!

  if mode == :test
    require "minitest/autorun"

    class PoruaToolingTest < Minitest::Test
      def test_pubspec_metadata_is_valid
        pub = PoruaTooling.load_pubspec
        assert_equal "porua", pub["name"]
        refute_nil pub["version"]
      end

      def test_channel_contract_exposes_core_methods
        methods = PoruaTooling.extract_method_channel_contract
        assert_includes methods, "getThumbnail"
        assert_includes methods, "getReadingEnvironment"
        assert_includes methods, "simplifyStroke"
      end

      def test_ruby_layer_present
        audit = PoruaTooling.audit_stack
        assert audit.fetch("Ruby Automation")[:ready]
      end
    end
  else
    exit(PoruaTooling.print_audit)
  end
end
