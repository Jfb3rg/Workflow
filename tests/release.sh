#!/usr/bin/env bash
# Testa versionsföljd och publicering i ett separat git-arkiv utan nätverk.
set -euo pipefail
script="$PWD/.github/release.sh"
export RUNNER_TEMP
RUNNER_TEMP=$(mktemp -d)
trap 'rm -rf "$RUNNER_TEMP"' EXIT
cd "$RUNNER_TEMP"
git init -q -b main
git config user.name Test
git config user.email test@example.org
mkdir unraid static
for file in unraid/workflow.xml static/workflow.png install-unraid.sh LICENSE; do
    echo test > "$file"
done
export GITHUB_SHA GITHUB_REF=refs/heads/main GITHUB_REPOSITORY=test/workflow
export GITHUB_ACTOR=test IMAGE=test/workflow GH_TOKEN=test
commit() {
    git commit -q --allow-empty -m "$1"
    GITHUB_SHA=$(git rev-parse HEAD)
}
check_version() {
    bash "$script" version > version.env
    grep -Fxq "TAG=$1" version.env
    grep -Fxq "PREVIOUS=$2" version.env
    export TAG PREVIOUS
    source version.env
}
gh() {
    case "$*" in
        "api "*/git/ref/heads/main*) echo "${MAIN:-$GITHUB_SHA}" ;;
        "api "*/releases*) if [[ -n $PREVIOUS ]]; then printf '%s\tfalse\n' "$PREVIOUS"; fi
            if [[ -n ${STATE:-} ]]; then printf '%s\t%s\n' "$TAG" "$STATE"; fi ;;
        "api --method POST "*) git tag "$TAG" "$GITHUB_SHA" ;;
        "release "*) echo "$*" >> calls ;;
        *) return 1 ;;
    esac
}
docker() {
    echo "$*" >> calls
    case "$1" in
        login) cat >/dev/null ;;
        buildx)
            if [[ ! -e uploaded ]]; then echo "not found" >&2; return 1; fi
            if [[ $4 == *:latest ]]; then
                printf 'Digest: sha256:%064d\n' "${LATEST:-1}"
            else
                printf 'Digest: sha256:%064d\n' 1
            fi ;;
        pull) test -e uploaded ;;
        inspect)
            if [[ $3 == *revision* ]]; then echo "$GITHUB_SHA"; else echo "${TAG#v}"; fi ;;
        push)
            if [[ ${FAIL_PUSH:-} ]]; then return 1; fi
            touch uploaded ;;
    esac
}
export -f gh docker
commit Första
check_version v0.1.0 ""
if FAIL_PUSH=1 bash "$script" publish; then exit 1; fi
test -z "$(git tag)"
bash "$script" publish
grep -q '^release create v0.1.0 ' calls
grep -q 'Första versionen' workflow-release.md
check_version v0.1.0 ""
: > calls
STATE=false bash "$script" publish
test ! -s calls

commit "Förbättra importen"
check_version v0.1.1 v0.1.0
MAIN=annan bash "$script" publish
test ! -s calls
rm uploaded
bash "$script" publish
grep -Fxq -- '- Förbättra importen' workflow-release.md
grep -q '^release create v0.1.1 ' calls

: > calls
if LATEST=2 bash "$script" publish; then exit 1; fi
if grep -q '^release ' calls; then exit 1; fi
STATE=true bash "$script" publish
grep -q '^release upload v0.1.1 ' calls
grep -q '^release edit v0.1.1 ' calls

commit Nytt
git tag v0.1.9
git tag v0.1.10-rc1
git tag test
commit Nästa
check_version v0.1.10 v0.1.9
echo 'Versionsnummer, ändringslogg, omkörning och äldre bygge OK'
