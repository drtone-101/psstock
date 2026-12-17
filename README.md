# PS Stock — Phase 1 (local-only)
Run on localhost (camera scanning needs localhost or HTTPS):

    cd ps-stock
    npx http-server -p 8080     # or: python3 -m http.server 8080
    # open http://localhost:8080

Data lives only in this browser. Use the "ข้อมูล" tab to export a JSON backup regularly.
Tests: `node tests/core.test.js` · `node tests/e2e.smoke.js` (needs playwright).
