MRuby::CrossBuild.new("rad-mruby") do |conf|
  conf.toolchain :emscripten
  conf.disable_lock
  conf.cc.defines += %w[MRB_NO_STDIO MRB_INT64 MRB_NO_BOXING MRB_USE_DEBUG_HOOK PRISM_DEPTH_MAXIMUM=128]
  conf.cc.flags += %w[-Oz -flto -fstack-protector-strong -Werror=format-security]
  conf.gem core: "mruby-compiler"
end
