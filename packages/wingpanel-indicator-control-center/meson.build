project('wingpanel-indicator-control-center', 'vala', 'c', version: '0.1.0')

add_project_arguments('-DG_LOG_DOMAIN="io.elementary.wingpanel.control-center"', language: 'c')

model_deps = [dependency('glib-2.0'), dependency('gobject-2.0'), meson.get_compiler('c').find_library('m')]

test('model', executable(
    'test-model',
    'src/Model.vala',
    'tests/TestModel.vala',
    dependencies: model_deps,
))

wingpanel_dep = dependency('wingpanel')

# Linked in; the generated constructor registers them on load.
resources = import('gnome').compile_resources(
    'control-center-resources',
    'src/control-center.gresource.xml',
    source_dir: 'src',
)

view_sources = files(
    'src/Model.vala',
    'src/View.vala',
    'src/services/Audio.vala',
    'src/services/Bluetooth.vala',
    'src/services/Media.vala',
    'src/services/Power.vala',
    'src/services/Remote.vala',
    'src/services/Wifi.vala',
    'src/widgets/MediaCard.vala',
    'src/widgets/Page.vala',
    'src/widgets/SliderRow.vala',
    'src/widgets/Tile.vala',
)

view_deps = model_deps + [
    dependency('gio-2.0'),
    dependency('gio-unix-2.0'),
    dependency('gtk+-3.0'),
    dependency('libnm'),
    dependency('libnma'),
    dependency('libpulse'),
    declare_dependency(include_directories: 'src/compat'),
    dependency('libpulse-mainloop-glib'),
]

# The panel in a plain window, against whatever services the bus has.
# Not installed; see CLAUDE.md.
executable(
    'preview',
    view_sources,
    'tests/preview.vala',
    resources,
    dependencies: view_deps,
    build_by_default: false,
)

shared_module(
    'control-center-indicator',
    view_sources,
    'src/Indicator.vala',
    resources,
    dependencies: view_deps + [wingpanel_dep],
    install: true,
    install_dir: wingpanel_dep.get_variable(
        pkgconfig: 'indicatorsdir',
        pkgconfig_define: ['libdir', get_option('prefix') / get_option('libdir')],
    ),
)
