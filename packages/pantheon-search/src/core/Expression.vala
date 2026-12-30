/* Which queries are sums or conversions, and how to put them to qalc. */
namespace PantheonSearch {
    private const string[] FUNCTIONS = {
        "sqrt", "cbrt", "sin", "cos", "tan", "asin", "acos", "atan", "log", "ln", "exp",
        "abs", "round", "floor", "ceil", "pi", "e", "mod", "of"
    };

    /* What people type for these is not what qalc calls them ("f" is femto, "c" the speed of light). */
    private const string[,] UNITS = {
        {"f", "°F"}, {"c", "°C"}, {"k", "K"}, {"fahrenheit", "°F"}, {"celsius", "°C"},
        {"lbs", "lb"}, {"mph", "mi/h"}, {"kph", "km/h"}, {"kmh", "km/h"}, {"sqft", "ft^2"}, {"sqm", "m^2"}
    };

    private string unit (string typed) {
        for (int i = 0; i < UNITS.length[0]; i++) {
            if (typed.down () == UNITS[i, 0]) {
                return UNITS[i, 1];
            }
        }
        // Currency codes are upper case to qalc.
        return typed.length == 3 && typed.get_char (0).isalpha () && is_currency (typed.up ()) ? typed.up () : typed;
    }

    private bool is_currency (string code) {
        return code in new string[] {
            "USD", "CAD", "EUR", "GBP", "BRL", "JPY", "CHF", "AUD", "NZD", "CNY", "INR", "MXN", "SEK",
            "NOK", "DKK", "PLN", "CZK", "HUF", "ILS", "KRW", "SGD", "HKD", "ZAR", "TRY", "THB", "BTC"
        };
    }

    /**
     * The expression for qalc if `query` is a sum ("12*3", "15% of 80") or a
     * conversion ("5 km to miles", "20 usd in cad"), else null. It is strict:
     * qalc gives almost any text a meaning ("3 files" is a volume).
     */
    public string? to_expression (string query) {
        var text = query.strip ();
        if (text.has_prefix ("=")) {
            text = text.substring (1).strip ();
        }
        if (text.length > 200) {
            return null;
        }
        MatchInfo match;
        if (/^([\d.,]+(?:\s*[-+*\/]\s*[\d.,]+)*)\s*([^\d\s][^\s]*)\s+(?:to|in|as)\s+([^\d\s][^\s]*)$/i.match (text, 0, out match)) {
            return "%s %s to %s".printf (match.fetch (1).replace (",", ""), unit (match.fetch (2)), unit (match.fetch (3)));
        }
        if (!/\d/.match (text) || !/^[\d\s.,+\-*\/×÷^%()!a-z]+$/i.match (text)) {
            return null;
        }
        bool operation = /[+*\/×÷^%!(]|[\d)]\s*-\s*[\d(]|\bmod\b/i.match (text);
        if (!operation || /[+\-*\/×÷^(]\s*$/.match (text) || /^\d{4}-\d{1,2}(-\d{0,2})?$/.match (text)
            || /^\d{1,2}\/\d{1,2}\/\d{2,4}$/.match (text)) {
            return null;
        }
        try {
            var words = /[^a-z]+/i.split (text);
            foreach (unowned var word in words) {
                if (word != "" && !(word.down () in FUNCTIONS)) {
                    return null;
                }
            }
            text = /%\s*of\b/i.replace (text, -1, 0, "%*");
        } catch (RegexError e) {
            return null;
        }
        // A thousands separator would read as an argument separator.
        return / of /i.match (text) ? null : text.replace (",", "").replace ("×", "*").replace ("÷", "/").down ();
    }

    /** `text` as an address to open in the browser, or null if it does not look like one. */
    public string? to_address (string query) {
        var text = query.strip ();
        if (/^https?:\/\/\S+$/i.match (text)) {
            return text;
        }
        if (/^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,})(:\d+)?(\/\S*)?$/i.match (text)
            && !/\.(txt|md|pdf|png|jpe?g|gif|svg|zip|gz|py|rs|js|ts|sh|nix|vala|json|ya?ml|toml|csv|docx?|xlsx?|odt|mp[34]|mkv|iso|deb|exe|html?|css|log|conf)$/i.match (text)) {
            return "https://" + text;
        }
        return null;
    }
}
