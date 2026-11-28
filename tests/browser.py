import json
from pathlib import Path
from playwright.sync_api import sync_playwright
def address(page,q,r,z,extend=False):
    for id,value in zip(("q","r","z"),(q,r,z)):
        page.locator("#"+id).fill(str(value))
    page.locator("#addAddress" if extend else "#selectAddress").click()
def tab(page,name):
    page.locator('[data-tab="'+name+'"]').click()
with sync_playwright() as p:
    browser=p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page=browser.new_page(viewport={"width":1200,"height":800})
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto("http://127.0.0.1:8000/")
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    assert page.locator("#terrain").evaluate("(c)=>c.width>400")
    address(page,-3,0,0);address(page,-2,0,0,True);address(page,-3,0,1,True)
    tab(page,"assemblies");page.locator("#capture").click()
    assert "3 solid cells" in page.locator("#assemblyInfo").inner_text()
    with page.expect_download() as d:page.locator("#exportAssembly").click()
    assembly=json.loads(Path(d.value.path()).read_text());assert assembly["schema"]=="smi-hex-prefab/1"
    tab(page,"selection");address(page,2,0,0);tab(page,"assemblies");page.locator("#rotation").select_option("1")
    page.locator("#previewAssembly").click();assert page.locator("#apply").is_enabled()
    page.locator("#discard").click();assert page.locator("#apply").is_disabled()
    page.locator("#previewAssembly").click();page.locator("#apply").click()
    assert "Applied" in page.locator("#status").inner_text()
    page.locator("#undo").click();page.locator("#redo").click()
    with page.expect_download() as d:page.locator("#saveWorld").click()
    snapshot=json.loads(Path(d.value.path()).read_text());assert snapshot["schema"]=="smi-hex-save/1"
    page.screenshot(path="/tmp/atlas-worlds-workbench.png")
    tab(page,"selection");address(page,3,2,0);address(page,3,1,0,True)
    page.locator("#material").select_option("sand");page.locator('[data-height="1"]').click()
    assert "2 cell records" in page.locator("#status").inner_text()
    page.locator("#apply").click()
    page.once("dialog",lambda d:d.accept())
    page.locator("#importWorld").set_input_files({"name":"world.json","mimeType":"application/json","buffer":json.dumps(snapshot).encode()})
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('World restored')")
    assert page.locator("#undo").is_disabled()
    with page.expect_download() as d:page.locator("#saveWorld").click()
    assert json.loads(Path(d.value.path()).read_text())==snapshot
    # Fresh session validates a real exported file and can instantiate it.
    new=browser.new_page(viewport={"width":1200,"height":800});new.on("pageerror",lambda e:errors.append(str(e)))
    new.goto("http://127.0.0.1:8000/");new.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    tab(new,"assemblies");new.locator("#importAssembly").set_input_files({"name":"assembly.json","mimeType":"application/json","buffer":json.dumps(assembly).encode()})
    new.wait_for_function("document.querySelector('#status').textContent.startsWith('Imported')")
    tab(new,"selection");address(new,2,0,0);tab(new,"assemblies");new.locator("#previewAssembly").click();new.locator("#apply").click()
    assert "Applied" in new.locator("#status").inner_text()
    assert not errors,errors;browser.close()
print("Browser capture/export/fresh-import/rotate/preview/discard/apply/undo/redo passed")
