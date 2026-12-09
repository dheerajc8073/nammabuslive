Bengaluru bus map (demo)

Run:   python3 -m http.server 8000   (in this folder), then open http://localhost:8000/?demo
Needs internet for the base map (OpenFreeMap tiles) and MapLibre (cdnjs).

demo.js stands in for the server when ?demo is present: it generates routes, stops, timetables, speeds and buses in the browser
and answers the data/ and live/ requests the map makes. Everything it generates is invented.
Without ?demo (or with ?real), demo.js is skipped so the page uses real data/ and live/ files served beside index.html.

Not included: editor.js / editkit.js (need the edits server), planner.js / plannerui.js (need planner.worker.js and a timetable).
