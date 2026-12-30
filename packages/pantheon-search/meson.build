project('pantheon-search', 'vala', 'c', version: '0.1.0', meson_version: '>= 0.60')

add_project_arguments('-DG_LOG_DOMAIN="pantheon-search"', language: 'c')

vala = meson.get_compiler('vala')
gnome = import('gnome')

glib_dep = dependency('glib-2.0', version: '>= 2.74')
gobject_dep = dependency('gobject-2.0')
gio_dep = dependency('gio-2.0')
gio_unix_dep = dependency('gio-unix-2.0')
posix_dep = vala.find_library('posix')
m_dep = meson.get_compiler('c').find_library('m')

libexecdir = get_option('prefix') / get_option('libexecdir')

core = files('src/core/Clip.vala', 'src/core/Expression.vala', 'src/core/FileIndex.vala', 'src/core/Match.vala')

test('core', executable(
    'test-core',
    core,
    'src/clipboard/History.vala',
    'tests/TestCore.vala',
    dependencies: [glib_dep, gobject_dep, gio_dep, posix_dep, m_dep],
))

subdir('protocol')

executable(
    'io.github.arsfeld.search',
    core,
    'src/clipboard/History.vala',
    'src/clipboard/Paster.vala',
    'src/clipboard/Watcher.vala',
    'src/daemon/Desktop.vala',
    'src/daemon/Item.vala',
    'src/daemon/Launcher.vala',
    'src/daemon/Main.vala',
    'src/daemon/Shortcut.vala',
    'src/providers/Apps.vala',
    'src/providers/Files.vala',
    'src/providers/System.vala',
    'src/providers/Text.vala',
    'src/ui/ClipPreview.vala',
    'src/ui/Grid.vala',
    'src/ui/Row.vala',
    'src/ui/Shell.vala',
    'src/ui/Window.vala',
    configure_file(
        input: 'src/Config.vala.in',
        output: 'Config.vala',
        configuration: {'QALC': get_option('qalc')},
    ),
    gnome.compile_resources('search-resources', 'src/resources.gresource.xml', source_dir: 'src'),
    dependencies: [
        glib_dep, gobject_dep, gio_dep, gio_unix_dep, posix_dep, m_dep,
        dependency('gtk4'), dependency('gtk4-wayland'), dependency('gtk4-x11'), dependency('x11'),
        dependency('granite-7'),
        pantheon_desktop_shell_dep,
    ],
    install: true,
    install_dir: libexecdir,
)

executable(
    'pantheon-search',
    'src/cli/Main.vala',
    dependencies: [glib_dep, gobject_dep, gio_dep],
    install: true,
)

wingpanel_dep = dependency('wingpanel')
shared_module(
    'search-indicator',
    'src/indicator/Indicator.vala',
    dependencies: [glib_dep, gobject_dep, gio_dep, dependency('gtk+-3.0'), wingpanel_dep],
    install: true,
    install_dir: wingpanel_dep.get_variable(
        pkgconfig: 'indicatorsdir',
        pkgconfig_define: ['libdir', get_option('prefix') / get_option('libdir')],
    ),
)

install_data('data/io.github.arsfeld.search.gschema.xml', install_dir: get_option('datadir') / 'glib-2.0' / 'schemas')
paths = {'libexecdir': libexecdir}
configure_file(
    input: 'data/io.github.arsfeld.search.service.in',
    output: 'io.github.arsfeld.search.service',
    configuration: paths,
    install_dir: get_option('datadir') / 'dbus-1' / 'services',
)
configure_file(
    input: 'data/pantheon-search.service.in',
    output: 'pantheon-search.service',
    configuration: paths,
    install_dir: get_option('prefix') / 'lib' / 'systemd' / 'user',
)
gnome.post_install(glib_compile_schemas: true)
