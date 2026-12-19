# gen-gmpp-tables

Writes `src/lib/mushcode/gmpp/tables.generated.json` (function, command and Lisp tables of gmpp) and
`tests/fixtures/highlight/parity.golden.json` (the Go highlighter's tokens for `parity.corpus.json`).

    mkdir -p $SCRATCH/gen && cd $SCRATCH/gen
    cp <this dir>/main.go . && go mod init gen
    go mod edit -require github.com/waypointmu/gmpp@v0.0.0 -replace github.com/waypointmu/gmpp=<path to gmpp>
    GMPP_LISP_FUNCTAB=<path to gmpp>/dialect/lisp/functab.go go run . tables tables.generated.json
    go run . parity parity.corpus.json parity.golden.json
