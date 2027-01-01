#!/bin/bash
set -euo pipefail
umask 077
export COPYFILE_DISABLE=1
cd "$(dirname "$0")"
sdk=${CEF_SDK:?Supply matching SDK directory}
app=${WATCHPOINT_APP:-$PWD/probe/build/Watchpoint.app}
if [[ $(uname -sm) != "Darwin arm64" || $# != 1 || $1 != /* || $app != /* || $sdk != /* ]]; then
    echo "Expected Apple silicon macOS and absolute paths. Usage: ./stage.sh NEW_DIRECTORY" >&2
    exit 2
fi
out=$1
[[ -x "$app/Contents/MacOS/Watchpoint" ]]
mkdir "$out"
mkdir -p "$out"/{probe/build,examples,cef,package}
ditto --noextattr --norsrc "$app" "$out/probe/build/Watchpoint.app"
cp "$sdk"/{LICENSE.txt,CREDITS.html} "$out/cef/"
cp LICENSE README.md cli.cjs "$out/"
mkdir -p "$out/packages/playwright"
cp packages/playwright/approvals.cjs "$out/packages/playwright/"
skill="$out/skills/watchpoint"
mkdir -p "$skill"/{references,examples,scripts}
cp skills/watchpoint/SKILL.md "$skill/"
cp skills/watchpoint/references/{onboarding,integration,reviews}.md "$skill/references/"
cp skills/watchpoint/examples/publish.{behavior.md,spec.cjs} "$skill/examples/"
cp skills/watchpoint/scripts/status.cjs "$skill/scripts/"
cp LICENSE packages/playwright/{package.json,index.cjs,previous.cjs,report.cjs,evidence.cjs,approvals.cjs} "$out/package/"
COPYFILE_DISABLE=1 tar -czf "$out/adapter.tgz" -C "$out" package
rm "$out"/package/{LICENSE,package.json,index.cjs,previous.cjs,report.cjs,evidence.cjs,approvals.cjs}
rmdir "$out/package"
sed "s|require('../packages/playwright')|require(require.resolve('@watchpoint/playwright', { paths: [process.cwd()] }))|" examples/pair.cjs > "$out/examples/pair.cjs"
grep -q '@watchpoint/playwright' "$out/examples/pair.cjs"
