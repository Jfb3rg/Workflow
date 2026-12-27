#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p data
export WF_UID="$(id -u)" WF_GID="$(id -g)"
docker compose up -d --build
echo "WorkFlow finns på http://127.0.0.1:8717"
