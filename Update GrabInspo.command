#!/bin/zsh
set -e
cd "$(dirname "$0")"

echo ""
echo "======================================"
echo "       GrabInspo — One-click Update"
echo "======================================"
echo ""
echo "Fetching the latest project from GitHub..."
git pull --ff-only origin main

echo ""
echo "Checking and installing dependencies..."
npm install

echo ""
echo "Building the development extension..."
npm run build:dev

echo ""
echo "Opening Brave Extensions..."
open -a "Brave Browser" "brave://extensions" || open "brave://extensions"

echo ""
echo "Update build completed."
echo "On brave://extensions, click Reload on the GrabInspo card."
echo "Then refresh the video tab and reopen GrabInspo."
echo ""
read -r "REPLY?Press Return to close this window..."
