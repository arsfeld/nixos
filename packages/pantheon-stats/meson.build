project('pantheon-stats', 'vala', 'c', version: '0.1.0')

add_project_arguments('-DG_LOG_DOMAIN="io.github.arsfeld.stats"', language: 'c')

app_id = 'io.github.arsfeld.stats'
prefix = get_option('prefix')
pkglibdir = prefix / get_option('libdir') / 'pantheon-stats'

core = files(
    'src/core/Core.vala',
    'src/core/Processes.vala',
    'src/core/Sources.vala',
)
core_deps = [
    dependency('glib-2.0'),
    dependency('gio-2.0'),
    dependency('gobject-2.0'),
    meson.get_compiler('vala').find_library('posix'),
    meson.get_compiler('c').find_library('m'),
]

test('sources', executable('test-sources', core, 'src/core/Monitor.vala', 'tests/TestSources.vala', dependencies: core_deps))

# Drawn alike by the panel (GTK 3) and the app (GTK 4).
ui = core + files(
    'src/core/Monitor.vala',
    'src/ui/Compat.vala',
    'src/ui/Details.vala',
    'src/ui/Paint.vala',
)

wingpanel_dep = dependency('wingpanel')
panel_deps = core_deps + [dependency('gtk+-3.0'), wingpanel_dep]

configure_file(output: 'config.h', configuration: {'STATS_APP_PATH': '"@0@"'.format(prefix / get_option('bindir') / app_id)})

panel = shared_library(
    'pantheon-stats-panel',
    ui,
    'src/panel/Indicator.vala',
    'vapi/config.vapi',
    dependencies: panel_deps,
    install: true,
    install_dir: pkglibdir,
)
panel_dep = declare_dependency(link_with: panel, include_directories: '.')

foreach module : ['processor', 'memory', 'network']
    plugin = configure_file(
        input: 'src/panel/Plugin.vala.in',
        output: 'plugin-@0@.vala'.format(module),
        configuration: {'MODULE': module},
    )
    shared_module(
        'stats-' + module,
        plugin,
        dependencies: panel_deps + [panel_dep],
        install: true,
        install_dir: wingpanel_dep.get_variable(
            pkgconfig: 'indicatorsdir',
            pkgconfig_define: ['libdir', prefix / get_option('libdir')],
        ),
        install_rpath: pkglibdir,
    )
endforeach

executable(
    app_id,
    ui,
    'src/app/Main.vala',
    vala_args: ['-D', 'GTK4'],
    dependencies: core_deps + [dependency('gtk4'), dependency('granite-7')],
    install: true,
)

install_data('data/@0@.gschema.xml'.format(app_id), install_dir: get_option('datadir') / 'glib-2.0/schemas')
install_data('data/@0@.desktop'.format(app_id), install_dir: get_option('datadir') / 'applications')
install_data('data/@0@.svg'.format(app_id), install_dir: get_option('datadir') / 'icons/hicolor/scalable/apps')
install_data(
    'data/stats-processor-symbolic.svg',
    'data/stats-memory-symbolic.svg',
    'data/stats-network-symbolic.svg',
    install_dir: get_option('datadir') / 'icons/hicolor/symbolic/apps',
)

import('gnome').post_install(glib_compile_schemas: true, gtk_update_icon_cache: true)
