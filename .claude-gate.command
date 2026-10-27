#!/bin/zsh -l
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/share/pnpm:$PATH"
{
  echo "=== typecheck"; pnpm typecheck; echo "EXIT typecheck $?"
  echo "=== lint"; pnpm lint; echo "EXIT lint $?"
  echo "=== test"; pnpm test; echo "EXIT test $?"
} > .claude-gate.log 2>&1
echo DONE >> .claude-gate.log
