#!/bin/sh
# Sets the Worker's secrets. Paste each value from the Slack app's
# Basic Information page when wrangler asks. (TOKEN_ENC_KEY is already set.)
set -e
cd "$(dirname "$0")"
echo "Slack app → Basic Information → App Credentials (click Show next to each secret)."
for name in SLACK_SIGNING_SECRET SLACK_CLIENT_ID SLACK_CLIENT_SECRET; do
  echo
  echo "== $name =="
  npx wrangler secret put "$name"
done
echo
echo "All three set. Tell Claude you're done."
