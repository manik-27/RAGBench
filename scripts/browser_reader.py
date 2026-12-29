"""Evaluate the optional quantized browser reader on the locked passage replay."""

import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page()
    page.goto(sys.argv[1])
    results = page.evaluate(
        """async rows=>{
      const {readSpans}=await import('/neural.mjs')
      const results=[]
      for(const r of rows){
        const {answer,citation}=await readSpans(r.question,r)
        results.push({id:r.id,answer,citation})
      }
      return results
    }""",
        json.loads(Path("artifacts/retrieved.json").read_text()),
    )
    Path("artifacts/quantized.json").write_text(json.dumps(results))
    browser.close()
