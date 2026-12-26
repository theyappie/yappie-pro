#!/bin/bash
# usage: bash tests/run.sh      (or: npm test)
# Runs every test suite against this copy of the site, with made-up sources served from this computer (no request leaves it), and prints one line per suite.
# Exits with an error when any suite fails. The tests workflow (.github/workflows/test.yml) runs this on pull requests and on pushes that change code, so a change is checked.
set -u
R=$(cd "$(dirname "$0")/.." && pwd); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export ALLOW_PRIVATE_FETCH=1 # the made-up sources are served from 127.0.0.1, which the collector otherwise refuses (scripts/netguard.mjs)
export HOST_GAP_MS=0 # the suites read many made-up sources from one local address; the pause between requests to one site has a test of its own (audit)
fail=0
run() { n=$1; shift; if timeout 900 "$@" > "$T/$n.log" 2>&1; then echo "pass  $n  $(tail -1 "$T/$n.log" | cut -c1-90)"; else fail=1; echo "FAIL  $n"; tail -30 "$T/$n.log" | sed 's/^/      /'; fi; }
for t in collector collector_options collector_builtin collector_custom collector_hubs collector_names collector_backfill collector_admin outputs_stable twins plainterms openstates events calendar_dates audit; do
  run "$t" node "$R/tests/${t}_test.mjs" "$R" "$T/tmp_$t"
done
run fields node "$R/tests/fields_test.mjs" "$R"
run research node "$R/tests/research_test.mjs" "$R"
run design node "$R/tests/design_test.mjs" "$R"
run threads node "$R/tests/threads_test.mjs" "$R" "$R/data/feed.json" "$T/tmp_threads"
run events_span node "$R/tests/events_span_test.mjs" "$R"
run netguard env -u ALLOW_PRIVATE_FETCH node "$R/tests/netguard_test.mjs" "$R"
run admin_core node "$R/tests/admin_core_test.mjs" "$R"
run admin_names node "$R/tests/admin_names_test.mjs" "$R"
run admin_worker node "$R/tests/admin_worker_test.mjs" "$R" "$T/tmp_worker"
[ $fail = 0 ] && echo "All suites passed." || echo "Some suites failed."
exit $fail
