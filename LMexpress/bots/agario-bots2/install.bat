@echo off
cd /d "%~dp0"
node -e "if (Number(process.versions.node.split('.')[0]) < 22) process.exit(1)"
if errorlevel 1 (
    echo Install Node.js 22 or newer before running this installer.
    exit /b 1
)
npm ci --omit=dev --ignore-scripts
