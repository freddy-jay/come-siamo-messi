#!/bin/bash
# PostToolUse on Edit|Write: runs Prettier on the TypeScript file Claude just wrote, so
# `npm run format:check` never fails on an agent's edit. Same globs as `npm run format`.
# Never blocks: a file Prettier cannot parse is left to typecheck and lint to report.
set -uo pipefail

file=$(node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{process.stdout.write(JSON.parse(s).tool_input?.file_path??"")}catch{}})')
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
case "$file" in
  "$PWD"/src/*.ts | "$PWD"/scripts/*.ts | "$PWD"/test/*.ts | "$PWD"/server.ts | "$PWD"/eslint.config.js) ;;
  *) exit 0 ;;
esac
[ -x node_modules/.bin/prettier ] || exit 0
node_modules/.bin/prettier --write --log-level warn "$file" >&2 || true
exit 0
