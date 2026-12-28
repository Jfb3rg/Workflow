#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p data
export WF_UID="$(id -u)" WF_GID="$(id -g)"
if [ -n "${BACKUP_PATH:-}" ]; then
    docker compose -f compose.yaml -f compose.backup.yaml up -d --build
else
    docker compose up -d --build
fi
echo "WorkFlow finns på http://127.0.0.1:8717"
