#!/usr/bin/env bash
set -euo pipefail
paths=(backend/.env.homescore-ci frontend/public/.env.homescore-ci frontend/public/homescore-ci.sqlite-wal frontend/src/homescore-ci.zip backend/internal/homescore-ci.log)
for path in "${paths[@]}"; do
  (set -o noclobber; printf 'HOMESCORE_CI_PRIVATE_SENTINEL\n' > "$path")
done
trap 'rm -f -- "${paths[@]}"' EXIT

git ls-files -z | python3 -c '
import sys, re
for p in sys.stdin.buffer.read().split(b"\0"):
    if p == b".env.example":
        continue
    if re.search(rb"(^|/)(\.env(?:[./]|$)|\.data[^/]*(?:/|$))|\.(sqlite[\w-]*|db(?:-[\w-]+)?|zip|log|pem|key)$", p, re.I):
        sys.exit("Tracked file matches private-data paths: " + p.decode(errors="replace"))
'
docker build --file - . <<'DOCKERFILE'
FROM alpine:3.23
WORKDIR /context
COPY . .
RUN ! find . -name '*homescore-ci*' -print | grep . && \
    ! grep -rlF 'HOMESCORE_CI_PRIVATE_SENTINEL' . && \
    test ! -e .git && test ! -e .data && test ! -e .env
DOCKERFILE
