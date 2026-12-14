#!/bin/sh
# Offline page check: renders the shipped view with a stub LuCI runtime and
# asserts every field/notice/button is present and every payload shape
# (full, absent modem, stale radio cache) renders without throwing.
exec node tools/page-sim.js
