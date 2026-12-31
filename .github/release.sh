#!/usr/bin/env bash
set -euo pipefail

# Bara fullständiga versionsnummer räknas. En omkörning återanvänder sin tagg.
if [[ $1 == version ]]; then
    tags=$(git tag --sort=-v:refname | awk '/^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/')
    tag=
    previous=
    for ref in $tags; do
        if [[ $(git rev-parse "$ref^{commit}") == "$GITHUB_SHA" ]]; then
            tag=$ref
        else
            previous=$ref
            break
        fi
    done
    if [[ -z $tag ]]; then
        tag=v0.1.0
        if [[ -n $previous ]]; then
            tag="${previous%.*}.$((${previous##*.} + 1))"
        fi
    fi
    printf 'TAG=%s\nPREVIOUS=%s\n' "$tag" "$previous"
    exit 0
fi

[[ $1 == publish && $GITHUB_REF == refs/heads/main ]]
[[ $TAG =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]
repo="repos/$GITHUB_REPOSITORY"
main=$(gh api "$repo/git/ref/heads/main" --jq .object.sha)
if [[ $main != "$GITHUB_SHA" ]]; then
    echo "Main har uppdaterats. Det äldre bygget ska inte ersätta latest."
    exit 0
fi

# Utgå från publicerade utgåvor så att en avbruten körning inte döljer ändringar.
releases=$(gh api "$repo/releases" --paginate --jq '.[] | [.tag_name, .draft] | @tsv')
state=$(awk -v tag="$TAG" '$1 == tag {print ($2 == "true" ? "draft" : "published")}' <<< "$releases")
[[ -z $state || $state == draft || $state == published ]]
if [[ $state == published ]]; then
    echo "$TAG är redan publicerad."
    exit 0
fi

last=$(awk '$2 == "false" && $1 ~ /^v[0-9]+[.][0-9]+[.][0-9]+$/ {print $1}' <<< "$releases" | sort -Vr | sed -n '1p')
if [[ $last != "$PREVIOUS" ]]; then
    echo "::warning::Taggen $PREVIOUS saknar en publicerad utgåva. Ändringsloggen omfattar även dessa ändringar."
    PREVIOUS=$last
fi

files=(unraid/workflow.xml static/workflow.png install-unraid.sh LICENSE)
for file in "${files[@]}"; do test -s "$file"; done
notes="$RUNNER_TEMP/workflow-release.md"
{
    if [[ -z $PREVIOUS ]]; then
        cat <<'FIRST'
## Första versionen av WorkFlow för Unraid

- Importera flera PDF-scheman, spara turer och hantera flera jobb i samma kalender.
- Följ arbetstid, rast och nattpass per vecka, månad och år.
- Jämför arbetsresor och tjänsteresor för 2025–2027 och hämta ett preliminärt årsunderlag med källor som PDF.
- Välj utseende, byt lösenord och schemalägg säkerhetskopior till valfri mapp.
FIRST
    else
        printf '## Ändringar sedan %s\n\n' "$PREVIOUS"
        git log --no-merges --format='- %s' "$PREVIOUS..$GITHUB_SHA"
        printf '\n[Visa alla ändringar](https://github.com/%s/compare/%s...%s)\n' "$GITHUB_REPOSITORY" "$PREVIOUS" "$TAG"
    fi
    printf '\n## Unraid\n\n[Installera WorkFlow](https://github.com/%s/blob/%s/README.md#installera-på-unraid)\n\n' "$GITHUB_REPOSITORY" "$TAG"
    echo 'Ta en säkerhetskopia före uppdatering. Välj **Docker → Check for Updates** och behåll mappningen av Data.'
    printf '\nAvbild för denna version `%s:%s`. För löpande uppdateringar används `%s:latest`.\n' "$IMAGE" "$TAG" "$IMAGE"
} > "$notes"

upload=false
echo "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
if result=$(docker buildx imagetools inspect "$IMAGE:$TAG" 2>&1); then
    # Publiceringen kan ha avbrutits efter uppladdningen.
    docker pull "$IMAGE:$TAG"
    test "$(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$IMAGE:$TAG")" = "$GITHUB_SHA"
    test "$(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.version"}}' "$IMAGE:$TAG")" = "${TAG#v}"
else
    if [[ $result != *"not found"* && $result != *"MANIFEST_UNKNOWN"* ]]; then
        echo "$result" >&2
        exit 1
    fi
    docker push "$IMAGE:$GITHUB_SHA"
    docker tag "$IMAGE:$GITHUB_SHA" "$IMAGE:$TAG"
    upload=true
fi

# Reservera numret innan versionsavbilden läggs ut. Flytta aldrig en tagg.
if git show-ref --verify --quiet "refs/tags/$TAG"; then
    test "$(git rev-parse "$TAG^{commit}")" = "$GITHUB_SHA"
else
    gh api --method POST "$repo/git/refs" -f ref="refs/tags/$TAG" -f sha="$GITHUB_SHA" --silent
fi

if [[ $upload == true ]]; then
    docker push "$IMAGE:$TAG"
fi
docker tag "$IMAGE:$TAG" "$IMAGE:latest"
docker push "$IMAGE:latest"
digest() {
    docker buildx imagetools inspect "$1" | awk '/^Digest:/ {print $2}'
}
published=$(digest "$IMAGE:$TAG")
[[ $published =~ ^sha256:[0-9a-f]{64}$ ]]
test "$published" = "$(digest "$IMAGE:latest")"
printf '\nExakt avbild `%s@%s`\n' "$IMAGE" "$published" >> "$notes"

if [[ $state == draft ]]; then
    gh release upload "$TAG" --clobber "${files[@]}"
    gh release edit "$TAG" --notes-file "$notes" --draft=false --latest
else
    gh release create "$TAG" --verify-tag --latest --title "WorkFlow $TAG" --notes-file "$notes" "${files[@]}"
fi
