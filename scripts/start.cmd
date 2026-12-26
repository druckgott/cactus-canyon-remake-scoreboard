@echo off
rem Starts Pin Stream as a page in the browser: the same interface and the same data as the app.
rem Double-click it, keep the window open while playing and open the address it shows in Chrome or Edge.
title Pin Stream
cd /d "%~dp0.."
if not exist node_modules call npm ci || goto end
call npm start -- %*
:end
pause
