@echo off
setlocal
cd /d "%~dp0"
echo Starting LATIF Proposal Workspace...
runtime\node.exe server.mjs --open
if errorlevel 1 pause
