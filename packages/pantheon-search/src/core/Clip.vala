/* What one clipboard history entry is, and what is worth remembering. */
namespace PantheonSearch {
    public enum ClipKind {
        TEXT, LINK, COLOR, IMAGE, FILES;

        public string label () {
            switch (this) {
                case LINK: return "Link";
                case COLOR: return "Colour";
                case IMAGE: return "Image";
                case FILES: return "Files";
                default: return "Text";
            }
        }
    }

    /**
     * Whether the copying app asked for it not to be kept. Password managers
     * (KeePassXC, 1Password, Bitwarden) and browsers' own password lists offer
     * an extra type to say so; its name is the message, whatever it holds.
     */
    public bool is_secret (string[] mime_types) {
        foreach (unowned var type in mime_types) {
            var name = type.down ();
            if (name.contains ("passwordmanagerhint") || name.contains ("concealedtype")
                || name.contains ("transienttype") || name.contains ("clipboard-viewer-ignore")
                || name.contains ("excludeclipboardcontentfrommonitorprocessing")) {
                return true;
            }
        }
        return false;
    }

    public ClipKind classify (string text) {
        var stripped = text.strip ();
        if (/^(https?|ftp|mailto|magnet):\S+$/i.match (stripped)) {
            return LINK;
        }
        if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.match (stripped)) {
            return COLOR;
        }
        return TEXT;
    }

    /** One line for a list: the first words, however the text is laid out. */
    public string summary (string text, int limit = 160) {
        // Only the start is looked at, so a megabyte of log costs nothing.
        var start = text.char_count () > limit * 4 ? text.substring (0, text.index_of_nth_char (limit * 4)) : text;
        string line;
        try {
            line = /\s+/.replace (start.strip (), -1, 0, " ");
        } catch (RegexError e) {
            line = start.strip ();
        }
        return line.char_count () > limit ? line.substring (0, line.index_of_nth_char (limit)) + "…" : line;
    }

    /** The paths in a text/uri-list (or in x-special/gnome-copied-files, whose first line is a verb). */
    public string[] parse_uris (string list) {
        string[] uris = {};
        foreach (unowned var line in list.split ("\n")) {
            var uri = line.strip ();
            if (uri.contains ("://") && !uri.has_prefix ("#")) {
                uris += uri;
            }
        }
        return uris;
    }

    public string files_summary (string[] uris) {
        if (uris.length == 0) {
            return "Files";
        }
        var name = Path.get_basename (Uri.unescape_string (uris[0]) ?? uris[0]);
        return uris.length == 1 ? name : "%s and %d more".printf (name, uris.length - 1);
    }
}
