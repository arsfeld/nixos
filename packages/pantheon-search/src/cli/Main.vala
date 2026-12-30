/*
 * pantheon-search [toggle|show] [all|apps|files|actions|clipboard]
 *
 * What the keyboard shortcuts run. It only sends a message to the service
 * (starting it if need be) and links no toolkit, so it takes a few
 * milliseconds.
 */
int main (string[] args) {
    var action = args.length > 1 ? args[1] : "toggle";
    var mode = args.length > 2 ? args[2] : "all";
    if (!(action in new string[] {"toggle", "show"})
        || !(mode in new string[] {"all", "apps", "files", "actions", "clipboard"})) {
        printerr ("usage: pantheon-search [toggle|show] [all|apps|files|actions|clipboard]\n");
        return 2;
    }
    try {
        var parameter = new VariantBuilder (new VariantType ("av"));
        parameter.add ("v", new Variant.string (mode));
        Bus.get_sync (BusType.SESSION).call_sync (
            "io.github.arsfeld.search", "/io/github/arsfeld/search", "org.gtk.Actions", "Activate",
            new Variant ("(sava{sv})", action, parameter, new VariantBuilder (VariantType.VARDICT)),
            null, DBusCallFlags.NONE, 10000);
    } catch (Error e) {
        printerr ("pantheon-search: %s\n", e.message);
        return 1;
    }
    return 0;
}
