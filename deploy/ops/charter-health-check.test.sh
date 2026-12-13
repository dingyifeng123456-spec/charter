#!/bin/bash
# A health stamp far in the future must fail both checks, not read as ok: after a
# clock step back the age goes negative and a dead loop would stay unalerted until
# the clock caught up. Slight future skew within the stale window still passes.
set -u
cd "$(dirname "$0")" || exit 1
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
fail=0

run() { # run <name> <script> <env-var> <offset-ms> <want-exit> <want-text>
  local name=$1 script=$2 var=$3 offset=$4 want=$5 text=$6
  mkdir -p "$TMP/home/data"
  printf '{"at":%s,"problems":[]}' "$(( $(date +%s) * 1000 + offset ))" > "$TMP/home/data/health.json"
  local out rc
  out=$(env "$var=$TMP/home" bash "./$script" 2>&1); rc=$?
  if [ "$rc" = "$want" ] && printf '%s' "$out" | grep -q "$text"; then
    echo "ok - $name"
  else
    echo "FAIL - $name: exit $rc (want $want), output: $out"; fail=1
  fi
}

for pair in "allow charter-allow-check.sh CHARTER_ALLOW_HOME" "fund charter-fund-check.sh CHARTER_FUND_HOME"; do
  set -- $pair
  run "$1 far-future stamp fails" "$2" "$3" 86400000 1 "in the future"
  run "$1 slight future skew passes" "$2" "$3" 60000 0 "^ok:"
  run "$1 stale stamp fails" "$2" "$3" -86400000 1 "FAIL:"
  run "$1 fresh stamp passes" "$2" "$3" 0 0 "^ok:"
done

exit $fail
