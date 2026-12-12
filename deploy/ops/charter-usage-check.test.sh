#!/bin/bash
# A failed alert delivery must not mark the event seen: the next run retries it.
set -u
HERE="$(cd "$(dirname "$0")" && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/state" "$TMP/data" "$TMP/bin"
cp "$HERE/charter-usage-check.sh" "$TMP/bin/"
cat > "$TMP/data/door-ledger.json" <<'JSON'
[{"leaseId":"lease-outside-1","payer":"0x1111111111111111111111111111111111111111","createdAt":1,"ticksPaidByRenter":1,"offer":{"id":"demo"}}]
JSON
echo '{"leases":[],"renewed":[],"pitches":[],"decided":[],"residents":[]}' > "$TMP/state/usage-seen.json"
run() {
  CHARTER_OPS_ENV="$TMP/no-env" CHARTER_OPS_STATE="$TMP/state" CHARTER_DOOR_DATA="$TMP/data" \
    FIRST_PARTY_PAYERS= PROBE_PAYERS= CHARTER_ALLOW_ADDRESS= bash "$TMP/bin/charter-usage-check.sh" --alert
}
printf '#!/bin/bash\nexit 1\n' > "$TMP/bin/charter-alert.sh"
chmod +x "$TMP/bin/charter-alert.sh"
if run >"$TMP/out1" 2>&1; then echo "FAIL: failed delivery exited 0"; exit 1; fi
grep -q 'lease-outside-1' "$TMP/state/usage-seen.json" && { echo "FAIL: event marked seen before delivery"; exit 1; }
printf '#!/bin/bash\necho sent >> "%s/sent"\n' "$TMP" > "$TMP/bin/charter-alert.sh"
chmod +x "$TMP/bin/charter-alert.sh"
run >"$TMP/out2" 2>&1 || { echo "FAIL: retry run failed"; cat "$TMP/out2"; exit 1; }
grep -q 'lease-outside-1' "$TMP/state/usage-seen.json" || { echo "FAIL: event not marked seen after delivery"; exit 1; }
run >"$TMP/out3" 2>&1 || { echo "FAIL: quiet run failed"; cat "$TMP/out3"; exit 1; }
[ "$(wc -l < "$TMP/sent")" = 1 ] || { echo "FAIL: alert sent more than once"; exit 1; }
echo "usage-check retry: ok"
