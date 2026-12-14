#!/bin/bash
# A malformed edge answer is a failed read (exit 1, no alert state change),
# never a closed channel. The edge is a local python stub serving a body file.
set -u
cd "$(dirname "$0")" || exit 1
T=$(mktemp -d)
trap 'kill $SRV 2>/dev/null; rm -rf "$T"' EXIT
printf 'test-token' > "$T/token"
printf '[]' > "$T/body"
python3 - "$T/body" <<'PY' &
import http.server, sys
body_file = sys.argv[1]
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        data = open(body_file, 'rb').read()
        self.send_response(200)
        self.send_header('content-type', 'application/json')
        self.end_headers()
        self.wfile.write(data)
    def log_message(self, *a):
        pass
http.server.HTTPServer(('127.0.0.1', 18741), H).serve_forever()
PY
SRV=$!
sleep 1
fails=0
run() {
  EDGE_CONNECTOR_URL=http://127.0.0.1:18741 EDGE_BEARER_TOKEN_FILE="$T/token" \
  HOST_CHANNEL_ID=host-1 HOST_HEADROOM_MIN=5 CHARTER_ALERT=0 \
  ./charter-host-channel.sh 2>&1
}
case_body() {
  printf '%s' "$1" > "$T/body"
  out=$(run); rc=$?
  if [ "$rc" = "$2" ] && printf '%s' "$out" | grep -q "$3"; then
    echo "PASS $4"
  else
    echo "FAIL $4 (exit $rc): $out"; fails=1
  fi
}
case_body '[{"id":"host-1","collateral":1000000,"watermark":100000,"landed":0,"status":"open"}]' 0 '^ok:' 'healthy channel ok'
case_body 'not json' 1 'malformed channel list' 'non-JSON body is a failed read'
case_body '{"error":"x"}' 1 'malformed channel list' 'non-array body is a failed read'
case_body '[{"id":"host-1","collateral":1000000.5,"watermark":0,"landed":0,"status":"open"}]' 1 'malformed channel list' 'fractional micro is a failed read'
case_body '[{"id":"host-1","collateral":2000000000000000,"watermark":0,"landed":0,"status":"open"}]' 1 'malformed channel list' 'oversized micro is a failed read'
case_body '[{"id":"host-1","collateral":-1,"watermark":0,"landed":0,"status":"open"}]' 1 'malformed channel list' 'negative micro is a failed read'
case_body '[]' 1 'is not in the edge' 'empty list still alerts closed'
if [ "$fails" = 0 ]; then echo "all host-channel tests passed"; else echo "host-channel tests FAILED"; fi
exit "$fails"
