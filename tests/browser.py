import json
from pathlib import Path
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    browser=p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page=browser.new_page(viewport={"width":1280,"height":850});errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.goto("http://127.0.0.1:4173/")
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    stats=page.locator("#stats")
    assert stats.get_attribute("data-edited")=="0"
    canvas=page.locator("#view");box=canvas.bounding_box();assert box["width"]>750
    page.locator('[data-mode="add"]').click();page.locator("#strength").fill("100");page.locator("#falloff").fill("0")
    x=box["x"]+box["width"]*.5;y=box["y"]+box["height"]*.5
    page.mouse.move(x,y);page.mouse.down();page.mouse.move(x+30,y,steps=3)
    page.wait_for_function("Number(document.querySelector('#stats').dataset.preview)>0")
    assert stats.get_attribute("data-edited")=="0"
    page.keyboard.press("Escape");page.mouse.up();assert stats.get_attribute("data-edited")=="0"
    page.mouse.click(x,y);page.wait_for_function("Number(document.querySelector('#stats').dataset.edited)>0")
    assert stats.get_attribute("data-undo")=="1"
    page.locator("#undo").click();assert stats.get_attribute("data-edited")=="0"
    page.locator("#redo").click();assert int(stats.get_attribute("data-edited"))>0
    page.locator('[data-mode="carve"]').click();page.mouse.click(x,y)
    assert stats.get_attribute("data-undo")=="2"
    page.locator('[data-mode="smooth"]').click();page.mouse.click(x,y)
    assert stats.get_attribute("data-undo")=="3"
    page.locator("#strength").fill("50");page.locator("#falloff").fill("60")
    page.locator('[data-mode="flatten"]').click();page.mouse.click(x,y)
    assert stats.get_attribute("data-undo")=="4"
    page.locator("summary",has_text="Spatial pattern").click()
    page.locator("#patternAmount").fill("100");page.locator("#patternScale").fill("4");page.locator("#patternSeed").fill("29")
    page.locator('[data-mode="add"]').click();page.mouse.move(x,y);page.mouse.down()
    assert page.locator("#patternAmount").is_disabled()
    page.mouse.up();assert stats.get_attribute("data-undo")=="5"
    page.locator("#undo").click();assert stats.get_attribute("data-undo")=="4"
    page.locator("#redo").click();assert stats.get_attribute("data-undo")=="5"
    page.locator("summary",has_text="Terrain context").click()
    page.locator("#elevationMode").select_option("above");page.locator("#elevation").fill("48")
    page.mouse.click(x,y);assert stats.get_attribute("data-undo")=="5"
    page.locator("#elevation").fill("-16");page.mouse.click(x,y);assert stats.get_attribute("data-undo")=="6"
    page.locator("#undo").click();assert stats.get_attribute("data-undo")=="5"
    page.locator("#elevationMode").select_option("all")
    page.locator('[data-mode="paint"]').click();page.locator("#paintPanel").evaluate("(e)=>e.open=true")
    page.locator("#paintMode").select_option("pattern");page.locator("#patternAmount").fill("0")
    page.locator('[data-mode="paint"]').click();geometry=stats.get_attribute("data-edited")
    page.mouse.move(x,y);page.mouse.down();assert int(stats.get_attribute("data-paint-preview"))>0
    page.keyboard.press("Escape");page.mouse.up();assert stats.get_attribute("data-painted")=="0"
    page.mouse.click(x,y);assert int(stats.get_attribute("data-painted"))>0 and stats.get_attribute("data-edited")==geometry
    page.locator("#undo").click();assert stats.get_attribute("data-painted")=="0"
    page.locator("#redo").click();assert int(stats.get_attribute("data-painted"))>0
    with page.expect_download() as d:page.locator("#save").click()
    saved=json.loads(Path(d.value.path()).read_text());assert len(saved["samples"])>0 and len(saved["materials"])>0
    fresh=browser.new_page(viewport={"width":1280,"height":850});fresh.on("pageerror",lambda e:errors.append(str(e)))
    fresh.goto("http://127.0.0.1:4173/");fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    page.locator("summary",has_text="Brush library").click();page.locator("#brushName").fill("Test patterned paint")
    with page.expect_download() as bd:page.locator("#saveBrush").click()
    recipe=json.loads(Path(bd.value.path()).read_text());assert recipe["mode"]=="paint" and recipe["paint"]["mode"]=="pattern"
    fresh.locator("summary",has_text="Brush library").click()
    fresh.locator("#brushFile").set_input_files({"name":"brush.json","mimeType":"application/json","buffer":json.dumps(recipe).encode()})
    fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('Brush opened')")
    assert fresh.locator("#stats").get_attribute("data-painted")=="0" and fresh.locator("#stats").get_attribute("data-undo")=="0"
    with fresh.expect_download() as bd:fresh.locator("#saveBrush").click()
    assert json.loads(Path(bd.value.path()).read_text())==recipe
    invalid=dict(recipe,radius_m=3.25)
    fresh.locator("#brushFile").set_input_files({"name":"bad.json","mimeType":"application/json","buffer":json.dumps(invalid).encode()})
    fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('Could not open brush')")
    with fresh.expect_download() as bd:fresh.locator("#saveBrush").click()
    assert json.loads(Path(bd.value.path()).read_text())==recipe
    fresh.locator("#openFile").set_input_files({"name":"terrain.json","mimeType":"application/json","buffer":json.dumps(saved).encode()})
    fresh.wait_for_function("document.querySelector('#status').textContent==='Terrain opened'")
    assert fresh.locator("#stats").get_attribute("data-undo")=="0"
    with fresh.expect_download() as d:fresh.locator("#save").click()
    assert json.loads(Path(d.value.path()).read_text())==saved
    fresh.locator("#openFile").set_input_files({"name":"invalid.json","mimeType":"application/json","buffer":b'{"schema":"wrong"}'})
    fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('Could not open terrain')")
    assert int(fresh.locator("#stats").get_attribute("data-edited"))==len(saved["samples"])
    fresh.locator('[data-mode="scatter"]').click();fresh.locator("#placementPanel").evaluate("(e)=>e.open=true")
    fresh.locator("#scatterDensity").fill("100");fresh.locator("#scatterSpacing").fill("1")
    fresh.locator("#strength").fill("100");fresh.locator("#falloff").fill("0")
    fresh.locator('[data-mode="scatter"]').click()
    fresh.mouse.move(x,y);fresh.mouse.down();assert int(fresh.locator("#stats").get_attribute("data-placement-preview"))>0
    fresh.keyboard.press("Escape");fresh.mouse.up();assert fresh.locator("#stats").get_attribute("data-placed")=="0"
    fresh.mouse.click(x,y);assert int(fresh.locator("#stats").get_attribute("data-placed"))>0
    fresh.locator("#undo").click();assert fresh.locator("#stats").get_attribute("data-placed")=="0"
    fresh.locator("#redo").click();assert int(fresh.locator("#stats").get_attribute("data-placed"))>0
    with fresh.expect_download() as d:fresh.locator("#save").click()
    scene=json.loads(Path(d.value.path()).read_text());assert scene["schema"]=="atlas-worlds-scene/2"
    fresh.once("dialog",lambda d:d.accept());fresh.locator("#reset").click()
    fresh.locator("#openFile").set_input_files({"name":"scene.json","mimeType":"application/json","buffer":json.dumps(scene).encode()})
    fresh.wait_for_function("document.querySelector('#status').textContent==='Terrain opened'")
    assert int(fresh.locator("#stats").get_attribute("data-placed"))==len(scene["placements"])
    with fresh.expect_download() as d:fresh.locator("#save").click()
    assert json.loads(Path(d.value.path()).read_text())==scene
    fresh.close()
    page.locator("#right").click()
    page.wait_for_function("document.querySelector('#view').dataset.rotating==='false'")
    assert abs(float(canvas.get_attribute("data-yaw"))+30)<.01
    page.locator("#tiltUp").click();page.wait_for_function("document.querySelector('#view').dataset.rotating==='false'")
    assert 49<float(canvas.get_attribute("data-pitch"))<52
    page.locator("#topView").click();page.wait_for_function("document.querySelector('#view').dataset.rotating==='false'")
    assert abs(float(canvas.get_attribute("data-pitch"))-90)<.01
    triangles=stats.get_attribute("data-triangles")
    page.locator("#meshDetail").select_option("2");assert int(stats.get_attribute("data-triangles"))<int(triangles)
    page.locator("#meshDetail").select_option("1");assert stats.get_attribute("data-triangles")==triangles
    for mode in ["flat","wireframe","solid","overlay","mask","weights","shaded"]:
        page.locator("#viewMode").select_option(mode);assert canvas.get_attribute("data-view-mode")==mode
        assert stats.get_attribute("data-triangles")==triangles
    page.locator("#home").click()
    page.locator("#workspacePanel").evaluate("(e)=>e.open=true");page.locator("summary",has_text="New locked workspace").click()
    page.locator("#worldX").fill("32");page.locator("#worldY").fill("32");page.locator("#worldZ").fill("16");page.locator("#worldSpacing").fill("2")
    page.once("dialog",lambda d:d.accept());page.locator("#newWorld").click()
    assert "32 × 32 × 16" in page.locator("#dimensions").text_content()
    assert int(stats.get_attribute("data-triangles"))<int(triangles)
    page.locator("#showBounds").check()
    with page.expect_download() as d:page.locator("#save").click()
    workspace=json.loads(Path(d.value.path()).read_text());assert workspace["dimensions_m"]==[32,32,16] and workspace["spacing"]==2 and workspace["axes"]=="xyz-z-up"
    page.locator("#terrainTool").click();page.locator('[data-mode="mask"]').click();page.locator("#strength").fill("100");page.locator("#falloff").fill("0")
    page.mouse.click(x,y);assert int(stats.get_attribute("data-masked"))>0
    page.locator("#viewMode").select_option("mask");page.locator("#clearMask").click();assert stats.get_attribute("data-masked")=="0"
    page.locator("#undo").click();assert int(stats.get_attribute("data-masked"))>0
    page.locator("#redo").click();assert stats.get_attribute("data-masked")=="0"
    page.locator("#dynamicBrush").click();page.locator("#dynamicMode").select_option("paint");page.locator("#paintMode").select_option("mix");page.locator("#strength").fill("100");page.locator("#falloff").fill("0");page.locator("#updateLayer").click()
    page.locator("#dynamicMode").select_option("raise");page.locator("#addLayer").click()
    page.locator("#dynamicMode").select_option("scatter");page.locator("#scatterDensity").fill("100");page.locator("#scatterSpacing").fill("2");page.locator("#addLayer").click()
    assert page.locator("#layerList .layer-row").count()==3
    undo_before=int(stats.get_attribute("data-undo"))
    page.mouse.click(x,y)
    assert int(stats.get_attribute("data-edited"))>0 and int(stats.get_attribute("data-painted"))>0 and int(stats.get_attribute("data-placed"))>0
    assert int(stats.get_attribute("data-undo"))==undo_before+1
    page.locator("#undo").click();assert stats.get_attribute("data-edited")=="0" and stats.get_attribute("data-painted")=="0" and stats.get_attribute("data-placed")=="0"
    page.locator("#redo").click();assert int(stats.get_attribute("data-placed"))>0
    page.locator("#brushLibrary").evaluate("(e)=>e.open=true");page.locator("#brushName").fill("Layered meadow")
    with page.expect_download() as dl:page.locator("#saveBrush").click()
    layered=json.loads(Path(dl.value.path()).read_text());assert layered["schema"]=="atlas-worlds-dynamic-brush/1" and len(layered["layers"])==3
    page.locator("#saveInventoryBrush").click();page.locator("#inventoryToggle").click()
    page.locator("#inventoryList .inventory-entry").filter(has_text="Layered meadow").get_by_role("button",name="Pin",exact=True).click()
    page.locator("#closeInventory").click();page.locator("#terrainTool").click()
    page.locator("#hotbarSlots button").first.click();page.wait_for_function("document.querySelector('#status').textContent==='Activated · Layered meadow'")
    assert page.locator("#layerList .layer-row").count()==3
    with page.expect_download() as dl:page.locator("#saveBrush").click()
    assert json.loads(Path(dl.value.path()).read_text())==layered
    page.locator("#viewMode").select_option("shaded")
    page.screenshot(path="/tmp/atlas-worlds-foundation.png")
    controls=browser.new_page(viewport={"width":1280,"height":850});controls.on("pageerror",lambda e:errors.append(str(e)))
    controls.goto("http://127.0.0.1:4173/");controls.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    cv=controls.locator("#view");cs=controls.locator("#stats");cb=cv.bounding_box();cx=cb["x"]+cb["width"]*.5;cy=cb["y"]+cb["height"]*.5
    def terrain_samples():
        with controls.expect_download() as dl:controls.locator("#save").click()
        return json.loads(Path(dl.value.path()).read_text())["samples"]
    controls.locator("#strength").fill("100");controls.locator("#falloff").fill("0")
    controls.locator('[data-mode="lower"]').click();controls.mouse.click(cx,cy);expected_lower=terrain_samples()
    assert expected_lower
    controls.locator("#undo").click();controls.locator('[data-mode="add"]').click()
    controls.keyboard.down("Control");controls.mouse.click(cx,cy);controls.keyboard.up("Control")
    assert terrain_samples()==expected_lower and controls.locator('[data-mode="add"]').get_attribute("aria-pressed")=="true"
    controls.locator("#undo").click();controls.mouse.click(cx,cy)
    controls.locator('[data-mode="smooth"]').click();controls.mouse.click(cx,cy);expected_smooth=terrain_samples()
    controls.locator("#undo").click();controls.locator('[data-mode="add"]').click()
    controls.keyboard.down("Shift");controls.mouse.move(cx,cy);controls.mouse.down();controls.keyboard.up("Shift")
    assert cv.get_attribute("data-brush-mode")=="smooth"
    controls.mouse.up();assert terrain_samples()==expected_smooth
    controls.keyboard.down("Alt");controls.mouse.click(cx,cy);controls.keyboard.up("Alt");assert int(cs.get_attribute("data-masked"))>0
    controls.keyboard.down("Control");controls.keyboard.down("Alt");controls.mouse.click(cx,cy);controls.keyboard.up("Alt");controls.keyboard.up("Control")
    assert cs.get_attribute("data-masked")=="0" and controls.locator('[data-mode="add"]').get_attribute("aria-pressed")=="true"
    controls.locator("#radius").fill("3");controls.locator("#falloff").fill("50");controls.locator("#strength").fill("50")
    controls.mouse.move(cx,cy);initial_height=cv.get_attribute("data-height");inner=float(cv.get_attribute("data-brush-inner-radius"))
    for modifier,selector,value in [("Control","#radius","4"),("Shift","#falloff","60"),("Alt","#strength","60")]:
        controls.keyboard.down(modifier);controls.mouse.wheel(0,-100)
        controls.wait_for_function("(a)=>document.querySelector(a[0]).value===a[1]",arg=[selector,value])
        controls.keyboard.up(modifier);assert cv.get_attribute("data-height")==initial_height
    assert float(cv.get_attribute("data-brush-inner-radius"))<4
    controls.locator("#radius").fill("3");controls.mouse.move(cx,cy);assert float(cv.get_attribute("data-brush-inner-radius"))<inner
    yaw=float(cv.get_attribute("data-yaw"));pitch=float(cv.get_attribute("data-pitch"))
    controls.mouse.move(cx,cy);controls.mouse.down(button="right");controls.mouse.move(cx+100,cy+40,steps=4);controls.mouse.up(button="right")
    assert abs(float(cv.get_attribute("data-yaw"))-yaw)>45 and float(cv.get_attribute("data-pitch"))>pitch+15
    controls.locator("#home").click();cv.focus()
    start=json.loads(cv.get_attribute("data-target"));controls.keyboard.down("w")
    controls.wait_for_function("(a)=>JSON.parse(document.querySelector('#view').dataset.target)[0]<a-.05",arg=start[0])
    controls.keyboard.up("w");after=json.loads(cv.get_attribute("data-target"));assert after[1]>start[1] and after[2]==start[2]
    controls.wait_for_timeout(120);assert json.loads(cv.get_attribute("data-target"))==after
    controls.keyboard.down("Shift");controls.keyboard.down("d")
    controls.wait_for_function("(a)=>JSON.parse(document.querySelector('#view').dataset.target)[0]>a+.05",arg=after[0])
    controls.keyboard.up("d");controls.keyboard.up("Shift");assert json.loads(cv.get_attribute("data-target"))[1]>after[1]
    before_pitch=float(cv.get_attribute("data-pitch"));controls.keyboard.press("r")
    controls.wait_for_function("document.querySelector('#view').dataset.rotating==='false'")
    assert abs(float(cv.get_attribute("data-pitch"))-before_pitch-15)<.01
    controls.close()
    page.set_viewport_size({"width":390,"height":844})
    page.wait_for_function("document.querySelector('#view').clientWidth>300")
    page.locator("#terrainTool").click();assert page.locator('[data-mode="add"]').is_visible()
    assert not errors,errors
    browser.close()
print("Independent volumetric workspace: pointer sculpt, cancel, undo/redo, carve, rotate and responsive layout passed")
