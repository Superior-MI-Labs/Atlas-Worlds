import json
from pathlib import Path
from playwright.sync_api import sync_playwright
def address(page,q,r,z,extend=False):
    for id,value in zip(("q","r","z"),(q,r,z)):page.locator("#"+id).fill(str(value))
    page.locator("#addAddress" if extend else "#selectAddress").click()
def tab(page,name):page.locator('[data-tab="'+name+'"]').click()
asset="smi.world.fantasy.recovered.chests-20261125.weathered-wood-chest"
with sync_playwright() as p:
    browser=p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page=browser.new_page(viewport={"width":1200,"height":800});errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto("http://127.0.0.1:8000/");page.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    tab(page,"library");page.locator("#browse").click();page.locator("#search").fill(asset)
    card=page.locator('[data-asset="'+asset+'"]');card.wait_for(timeout=120000);card.click()
    page.wait_for_function("!document.querySelector('#placeAsset').disabled",timeout=120000)
    page.locator("#placeAsset").click();page.locator("#apply").click();assert "1 objects" in page.locator("#footer").inner_text()
    tab(page,"selection");address(page,-2,0,0,True);tab(page,"assemblies");page.locator("#capture").click()
    with page.expect_download() as d:page.locator("#exportAssembly").click()
    assembly=json.loads(Path(d.value.path()).read_text());assert len(assembly["objects"])==1 and len(assembly["objects"][0]["visual"]["archive_sha256"])==64
    new=browser.new_page(viewport={"width":1200,"height":800});new.on("pageerror",lambda e:errors.append(str(e)))
    new.goto("http://127.0.0.1:8000/");new.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    tab(new,"assemblies");new.locator("#importAssembly").set_input_files({"name":"assembly.json","mimeType":"application/json","buffer":json.dumps(assembly).encode()})
    new.wait_for_function("document.querySelector('#status').textContent.startsWith('Imported')",timeout=120000)
    tab(new,"selection");address(new,2,0,0);tab(new,"assemblies");new.locator("#rotation").select_option("1");new.locator("#previewAssembly").click()
    assert new.locator("#apply").is_enabled();new.locator("#apply").click();assert "1 objects" in new.locator("#footer").inner_text()
    new.screenshot(path="/tmp/atlas-worlds-published-content.png")
    with new.expect_download() as d:new.locator("#saveWorld").click()
    saved=json.loads(Path(d.value.path()).read_text())
    fresh=browser.new_page(viewport={"width":1200,"height":800});fresh.on("pageerror",lambda e:errors.append(str(e)))
    fresh.goto("http://127.0.0.1:8000/");fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    fresh.once("dialog",lambda d:d.accept())
    fresh.locator("#importWorld").set_input_files({"name":"world.json","mimeType":"application/json","buffer":json.dumps(saved).encode()})
    fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('World restored')",timeout=120000)
    assert "1 objects" in fresh.locator("#footer").inner_text()
    with fresh.expect_download() as d:fresh.locator("#saveWorld").click()
    assert json.loads(Path(d.value.path()).read_text())==saved
    assert not errors,errors;browser.close()
print("Actual published Atlas chest archive verified, captured, exported, fresh-imported and rotated into a second world")
