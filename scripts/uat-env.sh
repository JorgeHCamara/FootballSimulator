#!/usr/bin/env bash
# The uat build's settings, after `vercel pull` and before `vercel build` (.github/workflows/deploy-uat.yml, issue #202).
#
# 1. NEXT_PUBLIC_SITE_URL is a sensitive variable on Vercel: `vercel pull` writes it as an empty string (only Vercel's own
#    build machines get its value). It's set in the pulled file to https://footsimu.com, the value uat has always been
#    built with (docs/DEPLOY.md), in the file itself: `vercel build` loads it, and its empty value would win over a
#    step's env.
#    Remove the runtime-only Redis settings from the build file, including empty Secret placeholders.
#    Vercel supplies them to the polls API on the uat deployment.
# 2. Then every project variable left empty fails the job, named (never its value), so a variable that pulls empty can't
#    build a wrong site quietly. Vercel's own system variables (VERCEL_*, TURBO_*, NX_*) are left out: some are empty
#    by design (no pull request). FOOTBALL_DATA_API_KEY must be there and not empty.
#
#   scripts/uat-env.sh [.vercel/.env.preview.local]
set -euo pipefail

file="${1:-.vercel/.env.preview.local}"
if [ ! -f "$file" ]; then
  echo "::error::$file not found: run \`vercel pull --environment=preview --git-branch=uat\` first."
  exit 1
fi

# 1. The site's address and runtime-only poll settings.
sed -E '/^(NEXT_PUBLIC_SITE_URL|UPSTASH_REDIS_REST_URL|UPSTASH_REDIS_REST_TOKEN)=/d' "$file" > "$file.tmp"
echo 'NEXT_PUBLIC_SITE_URL="https://footsimu.com"' >> "$file.tmp"
mv "$file.tmp" "$file"
echo "NEXT_PUBLIC_SITE_URL set to https://footsimu.com in $file"

# 2. Empty or missing project variables, by name.
empty=$(
  grep -E '^[A-Za-z_][A-Za-z0-9_]*=' "$file" |
    grep -vE '^(VERCEL|TURBO|NX)_' |
    awk '{ name = $0; sub(/=.*/, "", name); value = substr($0, length(name) + 2); gsub(/^"|"$/, "", value); if (value ~ /^[[:space:]]*$/) print name }' |
    sort -u | tr '\n' ' ' | sed 's/ $//'
)
grep -q '^FOOTBALL_DATA_API_KEY=' "$file" || empty="${empty:+$empty }FOOTBALL_DATA_API_KEY"
if [ -n "$empty" ]; then
  echo "::error::Pulled empty or missing (a sensitive variable can't be pulled): $empty. Give it a value the build can read, or set it here."
  exit 1
fi
echo "Every project variable in $file has a value."
