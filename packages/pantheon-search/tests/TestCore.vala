using PantheonSearch;

void assert_text (string? got, string? expected) {
    if (got != expected) {
        error ("got “%s”, expected “%s”", got ?? "(null)", expected ?? "(null)");
    }
}

ClipEntry text_entry (string text, int64 time) {
    return new ClipEntry () { kind = classify (text), text = text, time = time };
}

void main (string[] args) {
    Test.init (ref args);

    Test.add_func ("/match/order", () => {
        assert (match_score ("fire", fold ("Firefox")) == 90);
        assert (match_score ("firefox", fold ("Firefox")) == 100);
        assert (match_score ("code", fold ("Visual Studio Code")) == 75);
        assert (match_score ("vsc", fold ("Visual Studio Code")) == 65);
        assert (match_score ("fox", fold ("Firefox")) == 45);
        assert (match_score ("x", fold ("Firefox")) == 0);
        assert (match_score ("studio visual", fold ("Visual Studio Code")) > 60);
        assert (match_score ("visual chrome", fold ("Visual Studio Code")) == 0);
        assert (match_score ("cafe", fold ("Café")) == 100);
        assert (match_score ("", "anything") == 0);
    });

    Test.add_func ("/match/usage", () => {
        assert (decayed (4, 0, 14 * 86400) == 2);
        assert (decayed (4, 100, 0) == 4);
        assert (usage_boost (0) == 0);
        assert (usage_boost (3) > usage_boost (1) && usage_boost (1000) <= 12);
        assert_text (relative_time (0, 59), "Just now");
        assert_text (relative_time (0, 60), "1 minute ago");
        assert_text (relative_time (0, 7200), "2 hours ago");
        assert_text (relative_time (0, 86400), "Yesterday");
    });

    Test.add_func ("/expression/sums", () => {
        assert_text (to_expression ("2+2"), "2+2");
        assert_text (to_expression ("= 3 × 4"), "3 * 4");
        assert_text (to_expression ("1,500*1.13"), "1500*1.13");
        assert_text (to_expression ("15% of 80"), "15%* 80");
        assert_text (to_expression ("Sqrt(2)"), "sqrt(2)");
        assert_text (to_expression ("10 - 4"), "10 - 4");
        assert_text (to_expression ("-5+3"), "-5+3");
        foreach (var other in new string[] {
            "", "firefox", "3 files", "42", "12*", "2026-12-30", "30/12/2026", "f(3)", "mp3", "chapter 3 of 4", "command(1)"
        }) {
            assert_text (to_expression (other), null);
        }
    });

    Test.add_func ("/expression/conversions", () => {
        assert_text (to_expression ("5 km to miles"), "5 km to miles");
        assert_text (to_expression ("72f in c"), "72 °F to °C");
        assert_text (to_expression ("20 usd in cad"), "20 USD to CAD");
        assert_text (to_expression ("1,200 sqft to sqm"), "1200 ft^2 to m^2");
        assert_text (to_expression ("2 lbs as kg"), "2 lb to kg");
        assert_text (to_expression ("go to work"), null);
    });

    Test.add_func ("/expression/addresses", () => {
        assert_text (to_address ("elementary.io"), "https://elementary.io");
        assert_text (to_address ("http://localhost:8080/x"), "http://localhost:8080/x");
        assert_text (to_address ("docs.elementary.io/hig"), "https://docs.elementary.io/hig");
        assert_text (to_address ("notes.txt"), null);
        assert_text (to_address ("package.nix"), null);
        assert_text (to_address ("hello world.com"), null);
        assert_text (to_address ("3.14"), null);
    });

    Test.add_func ("/clip/kinds", () => {
        assert (classify (" https://elementary.io ") == LINK);
        assert (classify ("see https://elementary.io") == TEXT);
        assert (classify ("#3689e6") == COLOR);
        assert (classify ("#3689e") == TEXT);
        assert (is_secret ({"text/plain", "x-kde-passwordManagerHint"}));
        assert (is_secret ({"org.nspasteboard.ConcealedType"}));
        assert (!is_secret ({"text/plain", "text/html"}));
        assert_text (summary ("  one\n\ttwo  "), "one two");
        assert_text (summary ("ééééé", 3), "ééé…");
        assert (parse_uris ("copy\nfile:///a%20b\r\nfile:///c").length == 2);
        assert_text (files_summary ({"file:///x/a%20b", "file:///c"}), "a b and 1 more");
    });

    Test.add_func ("/clip/history", () => {
        string directory;
        try {
            directory = Path.build_filename (DirUtils.make_tmp ("search-XXXXXX"), "clipboard");
        } catch (Error e) {
            error (e.message);
        }
        var history = new History (directory);
        history.retention = 100;
        history.add (text_entry ("first", 1000));
        history.add (text_entry ("second", 1010));
        var image = new ClipEntry () { kind = IMAGE, time = 1020 };
        image.data["image/png"] = new Bytes ({1, 0, 2});
        history.add (image);
        // Copying the same again moves it to the front instead of doubling it.
        history.add (text_entry ("first", 1030));
        assert (history.entries.length == 3);
        assert_text (history.entries[0].text, "first");

        // Read back as it was, readable by nobody else.
        var again = new History (directory);
        assert (again.entries.length == 3);
        assert_text (again.entries[0].text, "first");
        assert (again.entries[1].data["image/png"].compare (new Bytes ({1, 0, 2})) == 0);
        Posix.Stat info;
        Posix.stat (Path.build_filename (directory, again.entries[0].id), out info);
        assert ((info.st_mode & 0777) == 0600);

        assert (again.search ("sec").length == 1);
        assert (again.search ("image").length == 1);
        again.retention = 100;
        again.expire (1115);
        assert (again.entries.length == 2);
        again.remove (again.entries[0]);
        assert (new History (directory).entries.length == 1);
        again.clear ();
        assert (new History (directory).entries.length == 0);
    });

    Test.add_func ("/files", () => {
        string root;
        try {
            root = DirUtils.make_tmp ("search-XXXXXX");
        } catch (Error e) {
            error (e.message);
        }
        foreach (var folder in new string[] {"Documents/Taxes", "node_modules/taxes", ".cache/taxes"}) {
            DirUtils.create_with_parents (Path.build_filename (root, folder), 0755);
        }
        assert (FileStream.open (Path.build_filename (root, "Documents", "Résumé 2026.pdf"), "w") != null);
        var index = FileIndex.build (root);
        assert (index.size == 3);
        var hits = index.search ("resume", 5);
        assert (hits.length == 1 && !hits[0].folder && hits[0].path.has_suffix ("Résumé 2026.pdf"));
        hits = index.search ("taxes", 5);
        assert (hits.length == 1 && hits[0].folder);
    });

    Test.run ();
}
