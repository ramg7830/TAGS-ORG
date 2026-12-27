#!/usr/bin/env bash
set +x
set -euo pipefail
umask 077
set -C
if [[ -e .dev.vars || -L .dev.vars ]]; then
  echo 'Existing .dev.vars kept. Edit RESEND_API_KEY in that file and restart Wrangler.' >&2
  exit 1
fi
echo 'This enables real membership and staff sign-in emails for this local preview.'
IFS= read -r -s -p 'Paste a sending-only Resend API key, then press Return. Input is hidden. ' key
printf '\n'
if [[ ! "$key" =~ ^re_[a-zA-Z0-9_-]{16,}$ ]]; then
  echo 'Invalid Resend key format. No file was created.' >&2
  exit 1
fi
printf 'RESEND_API_KEY=%s\n' "$key" > .dev.vars
unset key
echo 'Saved in .dev.vars. Restart the local preview with npm start, then refresh Admin → Members.'
