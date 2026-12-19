// Command gen-gmpp-tables writes the data the TypeScript highlighter shares with gmpp's Go package
// (github.com/waypointmu/gmpp/highlight): the function table, the command table and the Lisp table,
// and, for the parity test, the Go tokens of a corpus of inputs.
//
//	gen-gmpp-tables tables OUT.json
//	gen-gmpp-tables parity CORPUS.json OUT.json
//
// Run it inside a module that has `replace github.com/waypointmu/gmpp => <path to gmpp>` (see
// scripts/gen-gmpp-tables/README.md). The output is committed; nothing here runs at build time.
package main

import (
	"encoding/json"
	"fmt"
	"os"
	"regexp"
	"strings"

	"github.com/waypointmu/gmpp/dialect/mush"
	"github.com/waypointmu/gmpp/highlight"
)

// the same list as highlight/cmds.go (effect functions change the game)
var effectNames = []string{"set", "create", "pemit", "oemit", "remit", "lemit", "zemit", "cemit", "emit", "nspemit", "nsoemit", "nsremit", "nslemit", "nszemit", "nscemit", "nsemit",
	"trigger", "force", "tel", "link", "unlink", "open", "dig", "clone", "name", "parent", "chown", "chzone", "attrib_set", "wipe", "lock", "unlock",
	"destroy", "halt", "boot", "mail", "sql", "pcreate", "wait", "use", "fn_attr", "cobj", "mset", "lset"}

func main() {
	if len(os.Args) < 3 {
		fmt.Fprintln(os.Stderr, "usage: gen-gmpp-tables tables OUT | parity CORPUS OUT")
		os.Exit(2)
	}
	switch os.Args[1] {
	case "tables":
		tables(os.Args[2])
	case "parity":
		parity(os.Args[2], os.Args[3])
	}
}

func tables(out string) {
	eff := map[string]bool{}
	for _, n := range effectNames {
		eff[n] = true
	}
	var funcs [][]any
	for _, f := range mush.Funcs() {
		lazy := -1
		switch {
		case f.Name == "@@" || strings.Contains(f.Flags, "FN_LITERAL"):
			lazy = 0
		case strings.Contains(f.Flags, "FN_NOPARSE"):
			switch f.Name {
			case "ansi", "cand", "cor", "allof", "firstof", "localize", "modeval", "modraw", "objeval":
			default:
				if !strings.HasPrefix(f.Name, "regedit") {
					lazy = 1
				}
			}
		}
		bits := 0
		if eff[f.Name] {
			bits |= 1
		}
		if f.Name == "ansi" {
			bits |= 2
		}
		kinds := ""
		for _, k := range f.Kinds {
			kinds += fmt.Sprintf("%x", int(k.Kind))
		}
		rep := 0
		if f.Repeat {
			rep = 1
		}
		funcs = append(funcs, []any{f.Name, lazy, bits, kinds, rep})
	}
	lisps := lispTable()
	doc := map[string]any{
		"generatedBy": "scripts/gen-gmpp-tables (gmpp dialect/mush, dialect/lisp, highlight)",
		"funcs":       funcs,
		"commands":    highlight.CommandNames(),
		"lisp":        lisps,
	}
	write(out, doc)
}

// lispTable reads the names and kinds from gmpp's dialect/lisp/functab.go (the table is not exported
// as a list). The first entry of a name wins, as lisp.Lookup does. Kinds: 1 procedure, 2 special
// form, 3 macro.
func lispTable() [][]any {
	src := os.Getenv("GMPP_LISP_FUNCTAB")
	if src == "" {
		src = "dialect/lisp/functab.go"
	}
	b, err := os.ReadFile(src)
	check(err)
	re := regexp.MustCompile(`\{"([^"]+)", -?\d+, -?\d+, k(Proc|Special|Macro)`)
	kinds := map[string]int{"Proc": 1, "Special": 2, "Macro": 3}
	seen := map[string]bool{}
	var out [][]any
	for _, m := range re.FindAllStringSubmatch(string(b), -1) {
		if seen[m[1]] {
			continue
		}
		seen[m[1]] = true
		out = append(out, []any{m[1], kinds[m[2]]})
	}
	return out
}

type corpusEntry struct {
	Name    string   `json:"name"`
	Text    string   `json:"text"`
	Dialect string   `json:"dialect,omitempty"`
	Strict  bool     `json:"strict,omitempty"`
	Tier1   bool     `json:"tier1,omitempty"`
	Defines []string `json:"defines,omitempty"`
}

type outTok struct {
	C string   `json:"c"`
	S int      `json:"s"`
	E int      `json:"e"`
	F []string `json:"f,omitempty"`
	D int      `json:"d,omitempty"`
}

func parity(in, out string) {
	b, err := os.ReadFile(in)
	check(err)
	var corpus []corpusEntry
	check(json.Unmarshal(b, &corpus))
	res := map[string][]outTok{}
	for _, e := range corpus {
		o := highlight.Options{WithOff: true, ClosedDefines: true, Strict: e.Strict, Tier1: e.Tier1}
		o.Dialect, _ = highlight.DialectByName(e.Dialect)
		for _, d := range e.Defines {
			o.Defines = append(o.Defines, highlight.Define{Name: d, Value: "1"})
		}
		toks := highlight.Highlight(e.Text, o)
		us, ue := highlight.UTF16Offsets(e.Text, toks)
		list := make([]outTok, len(toks))
		for i, t := range toks {
			list[i] = outTok{t.Class.String(), int(us[i]), int(ue[i]), t.Flags.Names(), int(t.Depth)}
		}
		res[e.Name] = list
	}
	write(out, res)
}

func write(path string, v any) {
	b, err := json.Marshal(v)
	check(err)
	check(os.WriteFile(path, append(b, '\n'), 0o644))
}

func check(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
