#!/usr/bin/env bash
# Daily encrypted copy of the production database, stored off Supabase.
#
# Runs on a GitHub Actions runner (.github/workflows/db-backup.yml) or by hand.
# The copy is encrypted to a PUBLIC key (age) before it leaves this machine, so
# whoever runs this script, and whoever can read the storage bucket, cannot open it.
# Only the private key (kept by Rex, offline) can.
#
# Required environment (never echo these; GitHub masks secrets in logs):
#   SUPABASE_DB_URL   session-pooler connection string (IPv4; port 5432)
#   AGE_RECIPIENT     age public key, starts with "age1"
#   B2_KEY_ID, B2_APP_KEY, B2_BUCKET, B2_ENDPOINT   Backblaze B2 (S3 API) bucket key
# Optional:
#   HEALTHCHECK_URL   dead-man switch ping URL; pinged on success, "/fail" on failure
#   KEEP_DAILY (default 14), KEEP_MONTHLY (default 6)
#   DRY_RUN=1         dump, check and encrypt, but skip upload, prune and ping
set -Eeuo pipefail
set +x

: "${SUPABASE_DB_URL:?}" "${AGE_RECIPIENT:?}"
KEEP_DAILY="${KEEP_DAILY:-14}"
KEEP_MONTHLY="${KEEP_MONTHLY:-6}"
MIN_BYTES="${MIN_BYTES:-20000}"   # a real dump is far larger; smaller means something went wrong
DRY_RUN="${DRY_RUN:-0}"

if [[ "$DRY_RUN" != "1" ]]; then
  : "${B2_KEY_ID:?}" "${B2_APP_KEY:?}" "${B2_BUCKET:?}" "${B2_ENDPOINT:?}"
fi

case "$AGE_RECIPIENT" in age1*) ;; *) echo "AGE_RECIPIENT must be an age public key (age1...)" >&2; exit 2;; esac

ping_hc() { [[ -n "${HEALTHCHECK_URL:-}" && "$DRY_RUN" != "1" ]] && curl -fsS -m 20 --retry 3 -o /dev/null "${HEALTHCHECK_URL}$1" || true; }
work="$(mktemp -d)"
cleanup() { rm -rf "$work"; }
fail() { echo "BACKUP FAILED at line $1" >&2; ping_hc /fail; cleanup; exit 1; }
trap 'fail $LINENO' ERR
trap cleanup EXIT

stamp="$(date -u +%Y-%m-%d)"
name="sx-prod-${stamp}.dump.age"
dump="$work/db.dump"
enc="$work/$name"

export AWS_ACCESS_KEY_ID="${B2_KEY_ID:-}" AWS_SECRET_ACCESS_KEY="${B2_APP_KEY:-}" AWS_DEFAULT_REGION=us-east-1
# Newer aws-cli versions add checksum headers that B2's S3 API rejects.
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
s3() { aws s3api --endpoint-url "$B2_ENDPOINT" "$@"; }

echo "1/5 dumping (custom format, schemas public, auth, storage, supabase_migrations)"
pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --no-acl \
  --schema=public --schema=auth --schema=storage --schema=supabase_migrations \
  --file="$dump"

echo "2/5 checking the dump is readable"
size="$(stat -c %s "$dump")"
[[ "$size" -ge "$MIN_BYTES" ]] || { echo "dump too small ($size bytes)" >&2; exit 1; }
pg_restore --list "$dump" | grep -q 'TABLE DATA public profiles' || { echo "dump has no profiles data" >&2; exit 1; }

echo "3/5 encrypting to the public key"
age -r "$AGE_RECIPIENT" -o "$enc" "$dump"
rm -f "$dump"   # the only unencrypted copy, on a throwaway runner
enc_size="$(stat -c %s "$enc")"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "DRY RUN: encrypted $enc_size bytes; skipping upload. OK."
  exit 0
fi

echo "4/5 uploading"
s3 put-object --bucket "$B2_BUCKET" --key "daily/$name" --body "$enc" >/dev/null
remote="$(s3 head-object --bucket "$B2_BUCKET" --key "daily/$name" --query ContentLength --output text)"
[[ "$remote" == "$enc_size" ]] || { echo "upload size mismatch ($remote vs $enc_size)" >&2; exit 1; }
if [[ "$(date -u +%d)" == "01" ]]; then
  s3 copy-object --bucket "$B2_BUCKET" --key "monthly/$name" --copy-source "$B2_BUCKET/daily/$name" >/dev/null
fi

prune() { # prune <prefix> <keep>
  local prefix="$1" keep="$2" keys
  keys="$(s3 list-objects-v2 --bucket "$B2_BUCKET" --prefix "$prefix/" --query 'Contents[].Key' --output text | tr '\t' '\n' | grep '\.dump\.age$' | sort || true)"
  local total; total="$(printf '%s\n' "$keys" | grep -c . || true)"
  if [[ "$total" -gt "$keep" ]]; then
    printf '%s\n' "$keys" | head -n "$((total - keep))" | while read -r k; do
      echo "  removing $k"; s3 delete-object --bucket "$B2_BUCKET" --key "$k" >/dev/null
    done
  fi
}
echo "5/5 pruning (keep $KEEP_DAILY daily, $KEEP_MONTHLY monthly)"
prune daily "$KEEP_DAILY"
prune monthly "$KEEP_MONTHLY"

ping_hc ""
echo "Backup OK: $name ($enc_size bytes)"
