/* What the typed text itself means: a sum, a conversion, an address, or something to look up. */
namespace PantheonSearch.TextItems {
    public async void calculate (string query, GenericArray<Item> into, Cancellable cancellable) {
        var expression = to_expression (query);
        if (expression == null) {
            return;
        }
        string? output = null;
        try {
            // qalc fetches exchange rates itself when a currency needs newer ones.
            var process = new Subprocess (
                SubprocessFlags.STDOUT_PIPE | SubprocessFlags.STDERR_SILENCE,
                QALC, "-t", "-s", "autoconversion 0", "-s", "upxrates 1", "--", expression);
            var stop = cancellable.connect (() => process.force_exit ());
            yield process.communicate_utf8_async (null, null, out output, null);
            cancellable.disconnect (stop);
            if (!process.get_successful ()) {
                return;
            }
        } catch (Error e) {
            debug ("qalc: %s", e.message);
            return;
        }
        var answer = (output ?? "").strip ();
        // Warnings come first, on lines of their own.
        answer = answer.substring (answer.last_index_of_char ('\n') + 1).strip ().replace ("−", "-");
        if (answer == "" || answer.has_prefix ("error") || answer.has_prefix ("warning") || !/\d/.match (answer)
            || cancellable.is_cancelled ()) {
            return;
        }
        into.add (new Item (ANSWER, answer, query.strip (), new ThemedIcon ("io.elementary.calculator"), 300, () => {
            Paster.copy_text (answer);
        }) { verb = "Copy", copy_text = answer });
    }

    public void address (string query, GenericArray<Item> into) {
        var uri = to_address (query);
        if (uri != null) {
            into.add (new Item (MORE, "Open %s".printf (uri), "", browser_icon (), 150, () => Launcher.open_uri (uri)));
        }
    }

    /** Always there, last: the web, the app store, and a command. */
    public void look_up (string query, Settings settings, GenericArray<Item> into) {
        var text = query.strip ();
        if (text == "") {
            return;
        }
        if (text.has_prefix (">")) {
            var command = text.substring (1).strip ();
            if (command != "") {
                into.add (new Item (MORE, "Run “%s”".printf (command), "Command", new ThemedIcon ("utilities-terminal"), 200, () => {
                    try {
                        AppInfo.create_from_commandline (
                            "sh -c " + Shell.quote (command), command, AppInfoCreateFlags.NONE
                        ).launch (null, Gdk.Display.get_default ().get_app_launch_context ());
                    } catch (Error e) {
                        warning ("%s: %s", command, e.message);
                    }
                }) { verb = "Run" });
            }
            return;
        }
        var search = settings.get_string ("web-search");
        if (search.contains ("%s")) {
            into.add (new Item (MORE, "Search the web for “%s”".printf (text), "", browser_icon (), 1, () => {
                Launcher.open_uri (search.replace ("%s", Uri.escape_string (text)));
            }) { verb = "Search" });
        }
        var store = AppInfo.get_default_for_type ("x-scheme-handler/appstream", false);
        if (store != null && text.length > 1) {
            into.add (new Item (MORE, "Find “%s” in %s".printf (text, store.get_display_name ()), "", store.get_icon (), 0.5, () => {
                Launcher.open_uri ("appstream://" + Uri.escape_string (text));
            }) { verb = "Search" });
        }
    }

    private Icon browser_icon () {
        var browser = AppInfo.get_default_for_uri_scheme ("https");
        return browser == null || browser.get_icon () == null ? new ThemedIcon ("web-browser") : browser.get_icon ();
    }
}
