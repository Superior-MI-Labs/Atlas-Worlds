"""Exercise the real shared resolver and rendered materials/sprites using a pinned archive."""
import hashlib, io, json, struct, zipfile, zlib
from pathlib import Path
from playwright.sync_api import sync_playwright

def png(color):
    def chunk(kind,data):
        return struct.pack(">I",len(data))+kind+data+struct.pack(">I",zlib.crc32(kind+data)&0xffffffff)
    return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",8,8,8,6,0,0,0))+chunk(b"IDAT",zlib.compress((b"\x00"+bytes(color)*8)*8))+chunk(b"IEND",b"")

assets=[
    {"id":"fixture.grass","name":"Fixture grass","kind":"region","texture":"t","rect_px":[0,0,8,8],"material":{"schema":"smi-surface-material/1","channels":{"base_color":"self"},"role":"surface","repeat_intent":["repeat","repeat"],"suggested_coverage_m":[2,2]}},
    {"id":"fixture.fern","name":"Fixture fern","kind":"region","texture":"s","rect_px":[0,0,8,8],"spatial":{"height_ft":3.28084},"pivot":[.5,1]}
]
manifest={"schema":"smi-visual-pack/1","pack_id":"fixture","version":"1.0.0","license":"CC0-1.0","textures":{k:{"path":path,"width_px":8,"height_px":8,"color_space":"srgb"} for k,path in [("t","grass.png"),("s","fern.png")]},"assets":assets}
assets.append({"id":"fixture.chest","name":"Fixture chest","kind":"region","texture":"s","rect_px":[0,0,8,8],"spatial":{"height_ft":3.28084,"views":{"elevation_deg":35.264,"assets":["fixture.chest","fixture.chest.1","fixture.chest.2","fixture.chest.3"]}},"pivot":[.5,1]})
for i in range(1,4):
    assets.append({"id":"fixture.chest."+str(i),"name":"Chest direction "+str(i),"kind":"region","texture":"s" if i%2 else "t","rect_px":[0,0,8,8],"pivot":[.5,1]})
for ident,name,index in [["smi.material.gflow.fc1381de","Reference meadow",0],["smi.material.gflow.ede18f97","Reference trail",0],["smi.world.fantasy.recovered.trees-20261125.painted-broadleaf-tree","Reference broadleaf",1],["smi.world.fantasy.recovered.trees-20261125.golden-tree","Reference golden",1],["smi.world.fantasy.recovered.grass-20261125.green-grass-01","Reference grass one",1],["smi.world.fantasy.recovered.grass-20261125.green-grass-02","Reference grass two",1],["smi.world.fantasy.recovered.chests-20261125.weathered-wood-chest","Reference chest",1]]:
    assets.append(dict(assets[index],id=ident,name=name))
buffer=io.BytesIO()
with zipfile.ZipFile(buffer,"w",compression=zipfile.ZIP_DEFLATED) as archive:
    archive.writestr("manifest.json",json.dumps(manifest))
    archive.writestr("grass.png",png([245,24,185,255]))
    archive.writestr("fern.png",png([15,250,65,255]))
data=buffer.getvalue(); digest=hashlib.sha256(data).hexdigest()
catalog={"schema":"smi-public-catalog/1","packs":[{"id":"fixture","name":"Fixture","zip":"demo/fixture.zip","archive_sha256":digest,"immutable_zip":"archives/sha256/"+digest+".zip"}],"assets":[dict(a,pack="fixture") for a in assets],"concepts":[]}
# Catalog metadata is discovery-only; verified archive remains the source of actual content.
for candidate in catalog["assets"]:
    if candidate["id"] in ("fixture.grass","fixture.fern"):candidate["tags"]=["woodland","meadow"]

def setup(browser,tamper=False):
    page=browser.new_page(viewport={"width":1280,"height":850});errors=[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" and ("shader" in msg.text.lower() or "webgl" in msg.text.lower()) else None)
    def route(r):
        if r.request.url.endswith("public-catalog.json"):
            r.fulfill(body=json.dumps(catalog),content_type="application/json",headers={"access-control-allow-origin":"*"})
        elif r.request.url.endswith(digest+".zip"):
            r.fulfill(body=b"tampered" if tamper else data,content_type="application/zip",headers={"access-control-allow-origin":"*"})
        else:
            r.fulfill(status=404,body="not found",headers={"access-control-allow-origin":"*"})
    page.route("https://superior-mi-labs.github.io/Superior-MI-Icon-Atlas/**",route)
    page.goto("http://127.0.0.1:4173/")
    page.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    return page,errors

def select(page,name,button):
    page.locator("#catalogResults .catalog-item").filter(has_text=name).get_by_role("button",name=button,exact=True).click()
    page.wait_for_function("document.querySelector('#catalogStatus').textContent.startsWith('Verified exact Atlas archive')")

def stroke(page):
    box=page.locator("#view").bounding_box()
    page.mouse.click(box["x"]+box["width"]*.5,box["y"]+box["height"]*.5)

def download(page,selector):
    with page.expect_download() as d:page.locator(selector).click()
    return json.loads(Path(d.value.path()).read_text())

with sync_playwright() as p:
    browser=p.chromium.launch(args=["--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page,errors=setup(browser)
    page.locator("#catalogToggle").click()
    page.locator("#catalogResults .catalog-item").filter(has_text="Fixture grass").get_by_role("button",name="Find related",exact=True).click()
    page.wait_for_function("document.querySelector('#catalogStatus').textContent.includes('related suggestions')")
    assert page.locator("#catalogResults .catalog-item").count()==1
    assert "Fixture fern" in page.locator("#catalogResults").text_content()
    assert "woodland" in page.locator("#catalogResults .related-evidence").text_content()
    page.locator("#clearRelated").click()
    page.wait_for_function("document.querySelector('#catalogStatus').textContent.includes('candidate assets')")
    select(page,"Fixture grass","Use as A")
    select(page,"Fixture fern","Use for scatter")
    page.locator("#catalogToggle").click()
    page.locator('[data-mode="paint"]').click();page.locator("#paintPanel").evaluate("(e)=>e.open=true")
    page.locator("#paintBalance").fill("0")
    page.locator('[data-mode="paint"]').click()
    stroke(page)
    page.wait_for_function("Number(document.querySelector('#stats').dataset.painted)>0")
    page.locator("#viewMode").select_option("shaded")
    shaded=page.locator("#view").screenshot()
    page.locator("#viewMode").select_option("textured")
    textured=page.locator("#view").screenshot()
    assert shaded!=textured,"The texture shader must change the rendered terrain"
    page.locator("summary",has_text="Brush library").click()
    recipe=download(page,"#saveBrush")
    assert recipe["schema"]=="atlas-worlds-brush/4"
    assert recipe["paint"]["selection"][0]["ref"]["archive_sha256"]==digest
    page.locator('[data-mode="scatter"]').click();page.locator("#placementPanel").evaluate("(e)=>e.open=true")
    page.locator("#scatterDensity").fill("100");page.locator("#scatterSpacing").fill("1")
    page.locator('[data-mode="scatter"]').click();stroke(page)
    page.wait_for_function("Number(document.querySelector('#view').dataset.sprites)>0")
    scene=download(page,"#save")
    assert scene["schema"]=="atlas-worlds-scene/3"
    assert scene["placements"] and scene["materials"]
    page.locator("#workspacePanel").evaluate("(e)=>e.open=true");page.locator("summary",has_text="Reusable terrain regions").click()
    region=download(page,"#saveRegion")
    assert region["schema"]=="atlas-worlds-region/1" and region["bindings"][2]["ref"]["archive_sha256"]==digest
    fresh,more=setup(browser)
    fresh.locator("#openFile").set_input_files({"name":"scene.json","mimeType":"application/json","buffer":json.dumps(scene).encode()})
    fresh.wait_for_function("document.querySelector('#status').textContent==='Terrain opened'")
    assert download(fresh,"#save")==scene
    fresh.wait_for_function("Number(document.querySelector('#view').dataset.sprites)>0")
    fresh.locator("summary",has_text="Brush library").click()
    fresh.locator("#brushFile").set_input_files({"name":"brush.json","mimeType":"application/json","buffer":json.dumps(recipe).encode()})
    fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('Brush opened')")
    assert download(fresh,"#saveBrush")==recipe
    fresh.locator("#workspacePanel").evaluate("(e)=>e.open=true");fresh.locator("summary",has_text="Reusable terrain regions").click()
    fresh.locator("#regionFile").set_input_files({"name":"region.json","mimeType":"application/json","buffer":json.dumps(region).encode()})
    fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('Region opened')")
    fresh.locator("#regionOriginX").fill("5");fresh.locator("#regionOriginY").fill("0")
    fresh.locator("#regionTurn").select_option("1")
    fresh.once("dialog",lambda d:d.accept());fresh.locator("#insertRegion").click()
    fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('Region inserted')")
    fresh.locator("#undo").click();assert download(fresh,"#save")==scene
    fresh.locator("#regionFeather").fill("2")
    fresh.locator("#regionOriginX").fill("10")
    fresh.wait_for_function("document.querySelector('#regionStatus').textContent.includes('2 m inward transition')")
    fresh.once("dialog",lambda d:d.accept());fresh.locator("#insertRegion").click()
    fresh.wait_for_function("document.querySelector('#status').textContent.startsWith('Region inserted')")
    blended=download(fresh,"#save");assert blended!=scene
    fresh.locator("#undo").click();assert download(fresh,"#save")==scene
    fresh.locator("#redo").click();assert download(fresh,"#save")==blended
    creator,creator_errors=setup(browser)
    creator.locator("#catalogToggle").click()
    creator.locator("#catalogResults .catalog-item").filter(has_text="Fixture fern").get_by_role("button",name="Add to inventory",exact=True).click()
    creator.wait_for_function("document.querySelector('#status').textContent==='Saved to creator inventory'")
    creator.locator("#catalogToggle").click();creator.locator("#inventoryToggle").click()
    creator.locator("#inventoryList .inventory-entry").filter(has_text="Fixture fern").get_by_role("button",name="Pin",exact=True).click()
    creator.locator("#closeInventory").click();creator.locator("#hotbarSlots button").first.click()
    creator.wait_for_function("document.querySelector('#status').textContent==='Activated · Fixture fern'")
    stroke(creator);creator.wait_for_function("Number(document.querySelector('#stats').dataset.placed)===1")
    creator.locator("#undo").click();assert creator.locator("#stats").get_attribute("data-placed")=="0"
    creator.locator("#redo").click();assert creator.locator("#stats").get_attribute("data-placed")=="1"
    creator.reload();creator.wait_for_function("document.querySelector('#status').textContent.startsWith('Ready')")
    assert "Fixture fern" in creator.locator("#hotbarSlots button").first.text_content()
    creator.locator("summary",has_text="Brush library").click();creator.locator("#brushName").fill("Soft landscape");creator.locator("#saveInventoryBrush").click()
    creator.wait_for_function("document.querySelector('#status').textContent==='Brush saved to inventory'")
    creator.locator("#inventoryToggle").click();assert creator.locator("#inventoryList .inventory-entry").filter(has_text="Soft landscape").count()==1
    assert not creator_errors,creator_errors
    directional,directional_errors=setup(browser)
    directional.locator("#catalogToggle").click()
    select(directional,"Fixture chest","Use for scatter")
    select(directional,"Fixture fern","Add to collection")
    directional.locator("#catalogToggle").click()
    directional.locator("#scatterDensity").fill("100")
    directional.locator("#scatterSpacing").fill("1")
    directional.locator("#strength").fill("100")
    directional.locator("#falloff").fill("0")
    directional.locator("#radius").fill("5")
    directional.locator("#varyYaw").check()
    stroke(directional)
    directional.wait_for_function("Number(document.querySelector('#view').dataset.sprites)>2")
    world=download(directional,"#save")
    assert len({p["definition"]["ref"]["id"] for p in world["placements"]})==2
    before=directional.locator("#view").get_attribute("data-sprite-views")
    for i in range(6):
        directional.locator("#right").click()
        directional.wait_for_function("document.querySelector('#view').dataset.rotating==='false'")
    assert directional.locator("#view").get_attribute("data-sprite-views")!=before
    assert download(directional,"#save")==world
    assert not directional_errors,directional_errors
    study,study_errors=setup(browser)
    study.goto("http://127.0.0.1:4173/study.html")
    study.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    study.locator("#referenceWoodland").click()
    study.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready · Atlas woodland trail')")
    reference=json.loads(study.locator("#plan").input_value())
    assert len(reference["populations"])==4 and len(reference["props"])==1
    assert all(p["asset"]["ref"]["archive_sha256"]==digest for p in reference["populations"]+reference["props"])
    assert int(study.locator("#studyView").get_attribute("data-decorative-count"))>0
    assert int(study.locator("#studyView").get_attribute("data-sprites"))>0
    cv=study.locator("#studyView")
    assert cv.get_attribute("data-grounded-count")==cv.get_attribute("data-sprites")
    assert cv.get_attribute("data-contact-shadows")=="on"
    with_shadows=cv.screenshot()
    study.locator("#contactShadows").uncheck()
    assert cv.get_attribute("data-contact-shadows")=="off"
    assert cv.screenshot()!=with_shadows
    assert json.loads(study.locator("#plan").input_value())==reference
    study.locator("#contactShadows").check()
    study.locator("#backend").select_option("volume")
    assert json.loads(study.locator("#plan").input_value())==reference
    study.locator("#gameGrid").select_option("hex")
    assert int(study.locator("#studyView").get_attribute("data-game-cells"))>0
    study.locator("#assetQuery").fill("fixture fern");study.locator("#assetSearch").click()
    study.wait_for_function("document.querySelector('#assetResults').options.length===1")
    study.locator("#qualifyAsset").click()
    study.wait_for_function("document.querySelector('#assetSearchStatus').textContent==='Verified exact Atlas archive'")
    study.locator("#worldInstruction").fill("Add ferns beside the trail")
    request=download(study,"#exportRequest")
    assert request["qualified_assets"][0]["binding"]["ref"]["archive_sha256"]==digest
    assert request["context"]["scene"]==reference
    assert request["example_response"]["session_id"]==request["context"]["session_id"]
    # The exported shortlist is a snapshot: clearing the UI cannot alter its authorization.
    study.locator("#clearShortlist").click()
    reply=request["example_response"];reply["commands"]=[{"op":"append","collection":"props","value":{"id":"fixture-prop","point":[0,0],"asset":request["qualified_assets"][0]["binding"],"scale":1,"yaw_deg":0,"blocking":True}}]
    study.locator("#aiReplyFile").set_input_files({"name":"reply.json","mimeType":"application/json","buffer":json.dumps(reply).encode()})
    study.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert cv.get_attribute("data-scene-revision")==str(request["context"]["revision"])
    assert len(json.loads(study.locator("#plan").input_value())["props"])==2
    study.locator("#stageCancel").click();assert json.loads(study.locator("#plan").input_value())==reference
    assert cv.get_attribute("data-scene-revision")==str(request["context"]["revision"])
    study.locator("#previewAIReply").click();study.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    study.locator("#commitEdits").click()
    assert study.locator("#previewAIReply").is_disabled()
    assert "stale" in study.locator("#requestStatus").text_content()
    study.locator("#discardAIRequest").click();assert study.locator("#importAIReply").is_disabled()
    assert "No exported AI request" in study.locator("#requestStatus").text_content()
    study.locator("#undoScene").click();study.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    assert json.loads(study.locator("#plan").input_value())==reference
    study.locator("#redoScene").click();study.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    study.locator("#hierarchyFilter").fill("fixture-prop");study.locator("#worldHierarchy button",has_text="fixture-prop").click()
    study.locator("#moveSelected").click();study.locator("#homeStudy").click();box=cv.bounding_box();study.mouse.click(box["x"]+box["width"]*.57,box["y"]+box["height"]*.52)
    study.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    moved=json.loads(study.locator("#plan").input_value())["props"][1];assert moved["point"]!=[0,0] and moved["asset"]==reply["commands"][0]["value"]["asset"]
    study.locator("#stageCancel").click();assert json.loads(study.locator("#plan").input_value())["props"][1]["point"]==[0,0]
    # Current scene bindings remain available after clearing the additional shortlist.
    assert study.locator("#qualifiedAssets li").count()>=7
    study.locator("#hierarchyFilter").fill("fixture-prop");study.locator("#worldHierarchy button",has_text="fixture-prop").click()
    original=json.loads(study.locator("#plan").input_value());new_asset=original["props"][0]["asset"]
    key=study.locator("#propAsset option").filter(has_text="Reference chest").first.get_attribute("value")
    study.locator("#propAsset").select_option(key);study.locator("#replaceArtwork").click()
    study.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    changed=json.loads(study.locator("#plan").input_value());assert changed["props"][1]["asset"]==new_asset and changed["populations"]==original["populations"]
    study.locator("#stageCancel").click()
    assert not study_errors,study_errors
    # Phase 5 acceptance: start blank and author a complete connected scene via UI.
    # No full manifest injection; only the explicit, session-bound AI reply is JSON.
    work,work_errors=setup(browser)
    work.goto("http://127.0.0.1:4173/study.html")
    work.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    work.locator("#example").select_option("blank")
    work.wait_for_function("document.querySelector('#studyStatus').textContent.includes('New world')")
    world_canvas=work.locator("#studyView")
    def commit_preview():
        work.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
        assert work.locator("#stageApply").is_enabled()
        work.locator("#stageApply").click()
        work.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    def terrain_click(u,v):
        box=world_canvas.bounding_box()
        work.mouse.click(box["x"]+box["width"]*u,box["y"]+box["height"]*v)
    def qualify(query):
        work.locator("#assetQuery").fill(query)
        work.locator("#assetSearch").click()
        work.wait_for_function("document.querySelector('#assetSearchStatus').textContent.startsWith('1 metadata candidates')")
        work.locator("#qualifyAsset").click()
        work.wait_for_function("document.querySelector('#assetSearchStatus').textContent==='Verified exact Atlas archive'")
    for query in ["smi.material.gflow.fc1381de","smi.material.gflow.ede18f97","smi.world.fantasy.recovered.trees-20261125.painted-broadleaf-tree","smi.world.fantasy.recovered.chests-20261125.weathered-wood-chest"]:
        qualify(query)
    work.locator("#ground").select_option(label="Reference meadow")
    work.locator("#road").select_option(label="Reference trail")
    work.locator("#applyArt").click();commit_preview()
    work.locator("#homeStudy").click()
    work.locator("#sceneTool").select_option("path")
    terrain_click(.44,.57);terrain_click(.56,.57)
    work.locator("#finishPath").click();commit_preview()
    work.locator("#sceneTool").select_option("region")
    terrain_click(.38,.38);terrain_click(.62,.62);commit_preview()
    work.locator("#propAsset").select_option(label="Reference broadleaf")
    work.locator("#populationRadius").fill("12")
    work.locator("#populationDensity").fill("1")
    work.locator("#populationSpacing").fill("2")
    work.locator("#sceneTool").select_option("population")
    terrain_click(.45,.45);commit_preview()
    work.locator("summary",has_text="Create room template").click()
    work.locator("#previewKit").click();commit_preview()
    work.locator("#roomTemplate").select_option("template:kit-1")
    work.locator("#roomEntrance").select_option("south")
    work.locator("#sceneTool").select_option("room")
    work.locator("#homeStudy").click();terrain_click(.5,.5);commit_preview()
    work.locator("#roomEntrance").select_option("")
    work.locator("#joinSource").select_option("south")
    work.locator("#joinTarget").select_option(index=1)
    work.locator("#previewJoin").click();commit_preview()
    # Qualify a third exact surface, then blend it on the existing terrain.
    qualify("fixture.grass")
    work.locator("#layerMaterial").select_option(label="Fixture grass")
    work.locator("#layerRegion").select_option(index=1)
    work.locator("#addMaterialLayer").click();commit_preview()
    assert len(download(work,"#exportPlan")["surface_layers"])==1
    assert "480 KiB" in work.locator("#surfaceStats").text_content()
    work.locator("#surfaceDetail").select_option("vertex")
    work.locator("#surfaceDetail").select_option("raster")
    # Reuse the qualified palette on architectural parts; no geometry changes.
    work.locator("#hierarchyFilter").fill("kit-1");work.locator("#worldHierarchy button",has_text="kit-1").click()
    work.locator('#recordFields select[data-field="room_floor_material"]').select_option(label="Reference trail")
    work.locator('#recordFields select[data-field="room_wall_material"]').select_option(label="Fixture grass")
    work.locator('#recordFields select[data-field="room_roof_material"]').select_option(label="Reference meadow")
    work.locator("#previewRecord").click();commit_preview()
    before_ai=download(work,"#exportPlan")
    assert set(before_ai["room_templates"][0]["surfaces"])=={"floor","wall","roof"}
    assert len(before_ai["paths"])==1 and len(before_ai["regions"])==1 and len(before_ai["populations"])==1
    assert len(before_ai["rooms"])==2 and len(before_ai["room_connections"])==1
    assert int(world_canvas.get_attribute("data-sprites"))>0
    work.locator("#worldInstruction").fill("Name this Woodland inn and place a chest outside.")
    packet=download(work,"#exportRequest")
    chest=next(a["binding"] for a in packet["qualified_assets"] if a["name"]=="Reference chest")
    answer={**packet["example_response"],"commands":[{"op":"set","field":"name","value":"Woodland inn acceptance"},{"op":"append","collection":"props","value":{"id":"inn-chest","point":[-12,-6],"asset":chest,"scale":1,"yaw_deg":0,"blocking":False}}]}
    work.locator("#aiReplyFile").set_input_files({"name":"reply.json","mimeType":"application/json","buffer":json.dumps(answer).encode()})
    work.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert work.locator("#previewChanges").is_visible()
    work.locator("#stageCancel").click()
    assert download(work,"#exportPlan")==before_ai
    work.locator("#previewAIReply").click();commit_preview()
    finished=download(work,"#exportPlan")
    assert finished["name"]=="Woodland inn acceptance" and finished["props"][0]["asset"]["ref"]["archive_sha256"]==digest
    work.locator("#gameGrid").select_option("square")
    graph=download(work,"#exportGrid")
    assert graph["schema"]=="atlas-worlds-study-grid/1" and len(graph["links"])>=2
    work.locator("#undoScene").click()
    work.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    assert download(work,"#exportPlan")==before_ai
    project=download(work,"#saveProject")
    assert project["scene"]==before_ai and project["redo"][-1]==finished
    reopened,reopen_errors=setup(browser)
    reopened.goto("http://127.0.0.1:4173/study.html")
    reopened.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    reopened.locator("#projectFile").set_input_files({"name":"project.json","mimeType":"application/json","buffer":json.dumps(project).encode()})
    reopened.wait_for_function("document.querySelector('#projectStatus').textContent.includes('history restored')")
    assert download(reopened,"#exportPlan")==before_ai and reopened.locator("#previewAIReply").is_disabled()
    reopened.locator("#redoScene").click()
    reopened.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Woodland inn acceptance')")
    assert download(reopened,"#exportPlan")==finished
    reopened.locator("#gameGrid").select_option("square")
    assert download(reopened,"#exportGrid")==graph
    reopened.locator("#cameraMode").select_option("isometric")
    reopened.locator("#showRoofs").uncheck()
    reopened.screenshot(path="/tmp/atlas-worlds-phase5.png")
    assert not work_errors+reopen_errors,work_errors+reopen_errors
    print("Phase 5 complete creator workflow: blank world, exact fixture materials and sprites, path, region, population, joined rooms, AI proposal cancel/apply, project reopen, redo and deterministic grid export PASS")
    work.close();reopened.close()
    bad,bad_errors=setup(browser,True)
    bad.locator("#catalogToggle").click()
    bad.locator("#catalogResults .catalog-item").filter(has_text="Fixture grass").get_by_role("button",name="Use as A",exact=True).click()
    bad.wait_for_function("document.querySelector('#catalogStatus').textContent.includes('SHA-256 mismatch')")
    assert bad.locator("#stats").get_attribute("data-painted")=="0"
    assert not errors+more+bad_errors,errors+more+bad_errors
    page.screenshot(path="/tmp/atlas-worlds-content.png")
    browser.close()
print("Shared pinned Atlas resolver: catalog, texture, sprite, scene/brush roundtrip and tamper rejection passed")
