/* Matching and ranking, free of any toolkit so tests/TestCore.vala can cover it. */
namespace PantheonSearch {
    /** Lower case with accents removed, so "cafe" finds "Café". */
    public string fold (string text) {
        var decomposed = text.normalize (-1, NormalizeMode.ALL) ?? text;
        var builder = new StringBuilder ();
        unichar c;
        int i = 0;
        while (decomposed.get_next_char (ref i, out c)) {
            if (c.type () != UnicodeType.NON_SPACING_MARK) {
                builder.append_unichar (c.tolower ());
            }
        }
        return builder.str;
    }

    private bool starts_word (string text, int at) {
        if (at == 0) {
            return true;
        }
        int previous = at;
        unichar c;
        text.get_prev_char (ref previous, out c);
        return !c.isalnum ();
    }

    /** The first letter of every word: "visual studio code" is "vsc". */
    private string initials (string text) {
        var builder = new StringBuilder ();
        bool boundary = true;
        unichar c;
        int i = 0;
        while (text.get_next_char (ref i, out c)) {
            bool letter = c.isalnum ();
            if (letter && boundary) {
                builder.append_unichar (c);
            }
            boundary = !letter;
        }
        return builder.str;
    }

    private int word_score (string word, string text) {
        int at = text.index_of (word);
        if (at == 0) {
            return text.length == word.length ? 100 : 90;
        }
        int found = at;
        while (found > 0) {
            if (starts_word (text, found)) {
                return 75;
            }
            found = text.index_of (word, found + 1);
        }
        if (word.length > 1 && initials (text).has_prefix (word)) {
            return 65;
        }
        return at > 0 && word.length > 1 ? 45 : 0;
    }

    /**
     * How well folded `query` finds folded `text`: 0 for not at all, up to 100
     * for the same text. Every word of the query has to match somewhere.
     */
    public int match_score (string query, string text) {
        if (query == "") {
            return 0;
        }
        int whole = word_score (query, text);
        if (!query.contains (" ") || whole > 0) {
            return whole;
        }
        int sum = 0, words = 0;
        foreach (unowned var word in query.split (" ")) {
            if (word == "") {
                continue;
            }
            int score = word_score (word, text);
            if (score == 0) {
                return 0;
            }
            sum += score;
            words++;
        }
        return words == 0 ? 0 : sum / words - 5;
    }

    /**
     * Use counts that fade: each use is worth one point, halved every two
     * weeks, so last week's habits outrank last year's.
     */
    public double decayed (double points, int64 last_used, int64 now) {
        const double HALF_LIFE = 14 * 86400;
        return points * Math.pow (0.5, double.max (0, now - last_used) / HALF_LIFE);
    }

    /** The boost for something used this much: at most 12, less than a better kind of match is worth. */
    public double usage_boost (double points) {
        return 12 * (1 - Math.pow (0.6, points));
    }

    /** "2 minutes ago", for a list of recent things. */
    public string relative_time (int64 then, int64 now) {
        int64 minutes = (now - then) / 60;
        if (minutes < 1) {
            return "Just now";
        }
        if (minutes < 60) {
            return minutes == 1 ? "1 minute ago" : "%lld minutes ago".printf (minutes);
        }
        int64 hours = minutes / 60;
        if (hours < 24) {
            return hours == 1 ? "1 hour ago" : "%lld hours ago".printf (hours);
        }
        int64 days = hours / 24;
        return days == 1 ? "Yesterday" : "%lld days ago".printf (days);
    }
}
