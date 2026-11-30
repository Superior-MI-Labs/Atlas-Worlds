from playwright.sync_api import sync_playwright
import json
with sync_playwright() as p:
    browser=p.chromium.launch(args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page=browser.new_page(viewport={"width":1280,"height":850})
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto("http://127.0.0.1:4173/study.html")
    page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    assert page.locator("#studyView").get_attribute("data-terrain-triangles")=="3072"
    original=json.loads(page.locator("#plan").input_value())
    page.locator("#backend").select_option("volume")
    assert page.locator("#studyView").get_attribute("data-backend")=="volume"
    assert json.loads(page.locator("#plan").input_value())==original
    page.locator("#example").select_option("dungeon")
    page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Raised halls')")
    assert len(json.loads(page.locator("#plan").input_value())["structures"])==7
    page.locator("#gameGrid").select_option("square")
    assert int(page.locator("#studyView").get_attribute("data-game-cells"))>0
    assert "explicit links" in page.locator("#gridStatus").text_content()
    count=page.locator("#studyView").get_attribute("data-game-cells")
    page.locator("#backend").select_option("heightfield")
    assert page.locator("#studyView").get_attribute("data-game-cells")==count
    page.locator("#gameGrid").select_option("hex")
    assert int(page.locator("#studyView").get_attribute("data-game-cells"))>0
    page.locator("#resolution").select_option(".5")
    page.wait_for_function("document.querySelector('#studyView').dataset.terrainTriangles==='12288'")
    page.locator("#plan").fill('{"schema":"invalid"}');page.locator("#applyPlan").click()
    page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Rejected')")
    assert page.locator("#studyView").get_attribute("data-terrain-triangles")=="12288"
    assert not errors,errors
    page.screenshot(path="/tmp/atlas-worlds-study.png")
    browser.close()
print("Composition study: identical plan, both backends, multilevel structures, resolution and rejection passed")
