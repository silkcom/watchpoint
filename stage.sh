#!/bin/bash
set -euo pipefail
umask 077
export COPYFILE_DISABLE=1
cd "$(dirname "$0")"
embedded=0
if [[ ${1:-} == --with-probe ]]; then
    embedded=1
    shift
elif [[ ${1:-} == --live-only ]]; then
    shift
fi
if [[ $# != 1 || $1 != /* ]]; then
    echo "Usage: ./stage.sh [--with-probe] /absolute/new-directory" >&2
    exit 2
fi
out=$1
if (( embedded )); then
    sdk=${CEF_SDK:?Supply matching SDK directory}
    app=${WATCHPOINT_APP:-$PWD/probe/build/Watchpoint.app}
    if [[ $(uname -sm) != "Darwin arm64" || $app != /* || $sdk != /* ]]; then
        echo "Expected Apple silicon macOS and absolute paths" >&2
        exit 2
    fi
    [[ -x "$app/Contents/MacOS/Watchpoint" ]]
fi
mkdir "$out"
mkdir "$out/examples"
if (( embedded )); then
    mkdir -p "$out"/{probe/build,cef}
    ditto --noextattr --norsrc "$app" "$out/probe/build/Watchpoint.app"
    cp "$sdk"/{LICENSE.txt,CREDITS.html} "$out/cef/"
fi
mkdir "$out/package"
cp LICENSE README.md cli.cjs "$out/"
mkdir -p "$out/docs/images"
cp docs/embedded-probe.md docs/live-{migration,revisions,verification}.md "$out/docs/"
cp docs/images/{watchpoint-review,live-sessions}.png "$out/docs/images/"
mkdir -p "$out/packages/playwright"
cp packages/playwright/{approvals,browser,watch,observe,gallery,surface}.cjs "$out/packages/playwright/"
skill="$out/skills/watchpoint"
mkdir -p "$skill"/{references,examples,scripts}
cp skills/watchpoint/SKILL.md "$skill/"
cp skills/watchpoint/references/{onboarding,integration,reviews}.md "$skill/references/"
cp skills/watchpoint/examples/publish.{behavior.md,spec.cjs} "$skill/examples/"
cp skills/watchpoint/scripts/status.cjs "$skill/scripts/"
adapter=(packages/playwright/{package.json,browser.cjs,index.cjs,previous.cjs,report.cjs,evidence.cjs,approvals.cjs,embedded.cjs,live.cjs,live-panel.cjs,watch.cjs,observe.cjs,gallery.cjs,surface.cjs})
cp LICENSE "${adapter[@]}" "$out/package/"
COPYFILE_DISABLE=1 tar -czf "$out/adapter.tgz" -C "$out" package
rm "$out/package/LICENSE"
for file in "${adapter[@]}"; do
    rm "$out/package/${file##*/}"
done
rmdir "$out/package"
for example in pair sessions; do
    sed "s|require('../packages/playwright')|require(require.resolve('@watchpoint/playwright', { paths: [process.cwd()] }))|" "examples/$example.cjs" > "$out/examples/$example.cjs"
    grep -q '@watchpoint/playwright' "$out/examples/$example.cjs"
done
