#!/bin/zsh
set -e
cd "$(dirname "$0")"

OLD_HEAD="$(git rev-parse HEAD)"
echo ""
echo "GrabInspo — Sync latest GitHub changes"
echo "--------------------------------------"
git pull --ff-only origin main

CHANGED="$(git diff --name-only "$OLD_HEAD" HEAD)"
if echo "$CHANGED" | grep -Eq '^(package\.json|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock)$'; then
  echo ""
  echo "Dependency files changed. Installing packages..."
  npm install
  echo ""
  echo "Restart the WXT dev server with: npm run dev"
else
  echo ""
  echo "Source updated. If 'npm run dev' is running, WXT will rebuild and reload it."
  echo "If the dev server is stopped, start it with: npm run dev"
fi

echo ""
read -r "REPLY?Press Return to close..."
