#!/bin/sh
# Run by install.sh after copying bin/ into ~/.config/harness-accounts/bin.
#   $1            the program's folder
#   SHELL_SETUP=1 allowed to add a line to ~/.zshrc (install.sh --shell)
# `claude` and `codex` in bin/ are links to ha-wrap, which starts the real program
# on the account picked in the Accounts panel. For that, bin/ has to come first on
# PATH. Accounts, settings and usage in the folder are never touched.
set -e
bin="$1/bin"
ln -sf ha-wrap "$bin/claude"
ln -sf ha-wrap "$bin/codex"

line='export PATH="$HOME/.config/harness-accounts/bin:$PATH"'
rc="$HOME/.zshrc"
if grep -qF "$line" "$rc" 2>/dev/null; then
  echo "        claude and codex already go through it (~/.zshrc)"
elif [ "$SHELL_SETUP" = 1 ]; then
  printf '\n# harness-accounts: claude and codex follow the account picked in Herdr'"'"'s Accounts panel.\n# Keep this last so it stays in front of other PATH entries.\n%s\n' "$line" >> "$rc"
  echo "        added to ~/.zshrc: claude and codex go through it in new terminals"
else
  echo "        not switching yet: run ./install.sh --shell, or add this as the last line of ~/.zshrc:"
  echo "        $line"
fi
