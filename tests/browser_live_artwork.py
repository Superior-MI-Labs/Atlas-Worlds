"""Separate evidence check against public Atlas bytes, without intercepted routes.
Not a release dependency: public network/catalog availability may change.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright

report=Path("/tmp/atlas-worlds-live-artwork.json")
evidence={"status":"failed","source":"public Atlas; no intercepted requests"}
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
        page=browser.new_page(viewport={"width":1440,"height":960})
        errors=[];responses=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" and ("shader" in msg.text.lower() or "webgl" in msg.text.lower()) else None)
        page.on("response",lambda r:responses.append({"url":r.url,"status":r.status}) if r.url.startswith("https://superior-mi-labs.github.io/Superior-MI-Icon-Atlas/") else None)
        page.goto("http://127.0.0.1:4173/study.html")
        page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
        page.locator("#referenceWoodland").click()
        page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready · Atlas woodland trail') || document.querySelector('#studyStatus').textContent.startsWith('Rejected')",timeout=180000)
        evidence["scene_status"]=page.locator("#studyStatus").text_content()
        evidence["responses"]=responses
        assert evidence["scene_status"].startswith("Ready · Atlas woodland trail"),evidence["scene_status"]
        scene=json.loads(page.locator("#plan").input_value())
        bindings=scene["materials"][2:]+[r["asset"] for r in scene["populations"]+scene["props"]]
        evidence["bindings"]=bindings
        assert len(bindings)==7 and all(len(b["ref"]["archive_sha256"])==64 for b in bindings)
        assert any(r["url"].endswith("public-catalog.json") and r["status"]==200 for r in responses),responses
        for digest in {b["ref"]["archive_sha256"] for b in bindings}:
            assert any(r["url"].endswith(digest+".zip") and r["status"]==200 for r in responses),digest
        canvas=page.locator("#studyView")
        assert int(canvas.get_attribute("data-sprites"))>0
        assert canvas.get_attribute("data-grounded-count")==canvas.get_attribute("data-sprites")
        evidence["sprites"]=int(canvas.get_attribute("data-sprites"))
        for camera in ["isometric","dimetric"]:
            page.locator("#cameraMode").select_option(camera)
            canvas.screenshot(path="/tmp/atlas-worlds-live-"+camera+".png")
        assert json.loads(page.locator("#plan").input_value())==scene
        assert not errors,errors
        evidence["status"]="passed"
        browser.close()
except Exception as e:
    evidence["error"]=str(e)
    raise
finally:
    report.write_text(json.dumps(evidence,indent=2))
