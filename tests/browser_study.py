from playwright.sync_api import sync_playwright
import json
from pathlib import Path
with sync_playwright() as p:
    browser=p.chromium.launch(args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"])
    page=browser.new_page(viewport={"width":1280,"height":850})
    errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
    page.on("console",lambda msg:errors.append(msg.text) if msg.type=="error" and ("shader" in msg.text.lower() or "webgl" in msg.text.lower()) else None)
    page.goto("http://127.0.0.1:4173/study.html")
    page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    assert page.locator("#studyView").get_attribute("data-terrain-triangles")=="3072"
    original=json.loads(page.locator("#plan").input_value())
    assert int(page.locator("#studyView").get_attribute("data-grounded-count"))>0
    page.locator("#contactShadows").uncheck()
    assert page.locator("#studyView").get_attribute("data-contact-shadows")=="off"
    page.locator("#contactShadows").check()
    canvas=page.locator("#studyView")
    assert canvas.get_attribute("data-surface-detail")=="384x256"
    page.locator("#surfaceDetail").select_option("vertex")
    assert canvas.get_attribute("data-surface-detail")=="vertex" and canvas.get_attribute("data-terrain-triangles")=="3072"
    page.locator("#surfaceDetail").select_option("raster")
    page.locator("#cameraMode").select_option("dimetric")
    assert abs(float(canvas.get_attribute("data-pitch"))-30)<1e-6
    before=float(canvas.get_attribute("data-yaw"));page.locator("#studyRight").click()
    assert abs(float(canvas.get_attribute("data-yaw"))-before-90)<1e-6
    page.locator("#cameraMode").select_option("isometric")
    assert abs(float(canvas.get_attribute("data-pitch"))-35.26438968)<1e-5
    page.locator("#backend").select_option("volume")
    assert page.locator("#studyView").get_attribute("data-backend")=="volume"
    assert json.loads(page.locator("#plan").input_value())==original
    assert abs(float(canvas.get_attribute("data-pitch"))-35.26438968)<1e-5
    assert abs(float(canvas.get_attribute("data-yaw"))-before-90)<1e-6
    page.locator("#cameraMode").select_option("editor")
    assert abs(float(canvas.get_attribute("data-yaw"))-before)<1e-6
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
    page.locator("#example").select_option("rooms")
    page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Modular roadside rooms')")
    parts=int(canvas.get_attribute("data-room-parts"));assert parts>0
    before=int(canvas.get_attribute("data-visible-room-parts"));assert before==parts-2
    page.locator("#cellSize").select_option("1")
    assert "2 explicit links" in page.locator("#gridStatus").text_content()
    count=canvas.get_attribute("data-game-cells");room_plan=json.loads(page.locator("#plan").input_value())
    page.locator("#showRoofs").check();assert int(canvas.get_attribute("data-visible-room-parts"))==parts
    assert canvas.get_attribute("data-game-cells")==count and json.loads(page.locator("#plan").input_value())==room_plan
    page.locator("#showRoofs").uncheck()
    page.locator("#example").select_option("connected")
    page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Connected roadside inn')")
    assert "1 connected passages" in page.locator("#assemblyStats").text_content()
    assert "2 explicit links" in page.locator("#gridStatus").text_content()
    joined=json.loads(page.locator("#plan").input_value());assert len(joined["room_connections"])==1
    joined["rooms"][1]["center"][0]+=1
    page.locator("#plan").fill(json.dumps(joined));page.locator("#applyPlan").click()
    page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('thresholds must coincide')")
    assert "1 connected passages" in page.locator("#assemblyStats").text_content()
    page.locator("#exampleEdit").click()
    initial_revision=int(canvas.get_attribute("data-scene-revision"))
    page.locator("#previewEdits").click()
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert page.locator("#exportPlan").is_disabled()
    assert int(canvas.get_attribute("data-scene-revision"))==initial_revision
    page.locator("#cancelEdits").click()
    assert canvas.get_attribute("data-edit-preview")=="false"
    assert json.loads(page.locator("#plan").input_value())["name"]=="Connected roadside inn"
    page.locator("#previewEdits").click()
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    page.locator("#commitEdits").click()
    assert int(canvas.get_attribute("data-scene-revision"))==initial_revision+1
    assert json.loads(page.locator("#plan").input_value())["name"].startswith("Revised ")
    page.locator("#undoScene").click();page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready · Connected roadside inn')")
    page.locator("#redoScene").click();page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready · Revised')")
    page.locator("#previewEdits").click();page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Stale edit batch')")
    assert canvas.get_attribute("data-edit-preview")=="false"
    page.locator("#example").select_option("regional")
    page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Regional woodland composition')")
    assert canvas.get_attribute("data-region-count")=="2"
    page.locator("#sceneTool").select_option("hill")
    box=canvas.bounding_box();page.mouse.click(box["x"]+box["width"]*.5,box["y"]+box["height"]*.5)
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert len(json.loads(page.locator("#plan").input_value())["hills"])==2
    page.locator("#cancelEdits").click()
    assert len(json.loads(page.locator("#plan").input_value())["hills"])==1
    def local_model(route):
        if route.request.method=="OPTIONS":
            route.fulfill(status=204,headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type"});return
        if route.request.url.endswith("/api/tags"):
            reply={"models":[{"name":"fixture:latest","size":1000},{"name":"fixture:cloud","size":1000}]}
        else:
            body=route.request.post_data_json;packet=json.loads(body["messages"][1]["content"]);assert packet["instruction"]=="Rename the regional scene"
            batch=packet["example_response"];batch["commands"]=[{"op":"set","field":"name","value":"AI regional preview"}]
            reply={"done":True,"message":{"content":json.dumps(batch)}}
        route.fulfill(status=200,content_type="application/json",body=json.dumps(reply),headers={"access-control-allow-origin":"*"})
    page.route("http://127.0.0.1:11434/api/**",local_model)
    page.locator("summary",has_text="Local AI").click();page.locator("#connectModel").click()
    page.wait_for_function("document.querySelector('#localModel').options.length===1")
    page.locator("#worldInstruction").fill("Rename the regional scene")
    rev=canvas.get_attribute("data-scene-revision");page.locator("#generateModel").click()
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert canvas.get_attribute("data-scene-revision")==rev
    assert json.loads(page.locator("#plan").input_value())["name"]=="AI regional preview"
    page.locator("#cancelEdits").click()
    assert json.loads(page.locator("#plan").input_value())["name"]=="Regional woodland composition"
    page.locator("#hierarchyFilter").fill("clearing")
    page.locator("#worldHierarchy button",has_text="Clearing").click()
    page.locator('#recordFields input[data-field="name"]').fill("Glade")
    page.locator("#previewRecord").click()
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert json.loads(page.locator("#plan").input_value())["regions"][1]["name"]=="Glade"
    page.locator("#stageApply").click()
    page.locator("#undoScene").click();page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    assert json.loads(page.locator("#plan").input_value())["regions"][1]["name"]=="Clearing"
    with page.expect_download() as save:page.locator("#saveProject").click()
    project=Path(save.value.path()).read_bytes();assert json.loads(project)["redo"][-1]["regions"][1]["name"]=="Glade"
    page.locator("#example").select_option("forest");page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Woodland trail')")
    page.locator("#projectFile").set_input_files({"name":"project.json","mimeType":"application/json","buffer":project})
    page.wait_for_function("document.querySelector('#projectStatus').textContent.includes('history restored')")
    assert canvas.get_attribute("data-scene-revision")=="0"
    page.locator("#redoScene").click();page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    assert json.loads(page.locator("#plan").input_value())["regions"][1]["name"]=="Glade"
    page.locator("#hierarchyFilter").fill("Glade");page.locator("#worldHierarchy button",has_text="Glade").click()
    page.locator('#recordFields input[data-field="min"][data-axis="0"]').fill("-8")
    page.locator("#previewRecord").click();page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert json.loads(page.locator("#plan").input_value())["regions"][1]["min"][0]==-8
    page.locator("#stageCancel").click()
    # A simple flat scene with one region permits deterministic viewport picking.
    pick_scene={"schema":"atlas-worlds-study/1","name":"Selection fixture","seed":1,"spacing_m":1,"hills":[],"paths":[],"populations":[],"structures":[],"regions":[{"id":"center","name":"Central region","min":[-8,-8],"max":[8,8],"tags":[]}]}
    page.locator("#plan").fill(json.dumps(pick_scene));page.locator("#applyPlan").click();page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Selection fixture')")
    page.locator("#homeStudy").click();page.locator("#sceneTool").select_option("select");box=canvas.bounding_box();page.mouse.click(box["x"]+box["width"]*.5,box["y"]+box["height"]*.5)
    assert "Central region" in page.locator("#recordTitle").text_content()
    page.locator("#example").select_option("blank");page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('New world')")
    page.locator("#roomTemplate").select_option("builtin");page.locator("#roomEntrance").select_option("entry");page.locator("#roomTurns").select_option("1");page.locator("#sceneTool").select_option("room")
    page.locator("#homeStudy").click();box=canvas.bounding_box();page.mouse.click(box["x"]+box["width"]*.5,box["y"]+box["height"]*.5)
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    proposed=json.loads(page.locator("#plan").input_value());assert len(proposed["rooms"])==1 and proposed["rooms"][0]["turns"]==1 and len(proposed["room_templates"])==1
    page.locator("#stageApply").click();page.locator("#undoScene").click();page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    assert not json.loads(page.locator("#plan").input_value()).get("rooms")
    page.locator("#sceneTool").select_option("path");box=canvas.bounding_box()
    page.mouse.click(box["x"]+box["width"]*.45,box["y"]+box["height"]*.5);page.mouse.click(box["x"]+box["width"]*.55,box["y"]+box["height"]*.5)
    assert canvas.get_attribute("data-path-draft-points")=="2" and not json.loads(page.locator("#plan").input_value())["paths"]
    page.locator("#finishPath").click();page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert len(json.loads(page.locator("#plan").input_value())["paths"][0]["points"])==2
    page.locator("#stageApply").click();page.locator("#sceneTool").select_option("population");page.locator("#populationBlocking").uncheck()
    page.mouse.click(box["x"]+box["width"]*.5,box["y"]+box["height"]*.42)
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert json.loads(page.locator("#plan").input_value())["populations"][0]["blocking"] is False
    page.locator("#stageCancel").click();assert not json.loads(page.locator("#plan").input_value())["populations"]
    page.locator("#example").select_option("rooms");page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Modular roadside rooms')")
    # Create a template with two doors, then place it on a blank level site.
    page.locator("#example").select_option("blank");page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('New world')")
    page.locator("summary",has_text="Create room template").click();page.locator("#previewKit").click()
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert json.loads(page.locator("#plan").input_value())["room_templates"][0]["id"]=="kit-1"
    page.locator("#stageApply").click();page.locator("#roomTemplate").select_option("template:kit-1");page.locator("#roomEntrance").select_option("south");page.locator("#roomTurns").select_option("0");page.locator("#sceneTool").select_option("room")
    page.locator("#homeStudy").click();box=canvas.bounding_box();page.mouse.click(box["x"]+box["width"]*.5,box["y"]+box["height"]*.5)
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'");page.locator("#stageApply").click()
    page.locator("#roomEntrance").select_option("");page.locator("#joinSource").select_option("south");page.locator("#joinTarget").select_option(index=1);page.locator("#previewJoin").click()
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    joined=json.loads(page.locator("#plan").input_value());assert len(joined["rooms"])==2 and len(joined["room_connections"])==1 and len(joined["room_templates"])==1
    page.locator("#stageApply").click();page.locator("#undoScene").click();page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    assert len(json.loads(page.locator("#plan").input_value())["rooms"])==1
    page.locator("#example").select_option("regional");page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Regional woodland composition')")
    page.locator("#hierarchyFilter").fill("understory");page.locator("#worldHierarchy button",has_text="understory").click()
    page.locator('#recordFields select[data-field="near_population"]').select_option("canopy")
    page.locator('#recordFields input[data-field="near_distance"]').fill("3.5")
    page.locator('#recordFields input[data-field="max_slope_deg"]').fill("15")
    page.locator("#previewRecord").click();page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    proposed=json.loads(page.locator("#plan").input_value());assert proposed["populations"][1]["near"]["distance_m"]==3.5 and proposed["populations"][1]["max_slope_deg"]==15
    assert "Populations" in page.locator("#previewChanges").text_content()
    page.locator("#stageCancel").click();assert json.loads(page.locator("#plan").input_value())["populations"][1]["near"]["distance_m"]==2.5
    page.locator("#hierarchyFilter").fill("Paths");page.locator("#worldHierarchy button",has_text="Paths 1").click()
    page.locator('#recordFields button[data-action="add-waypoint"]').click()
    assert page.locator("#recordFields .waypoint").count()==3
    page.locator("#previewRecord").click();page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert len(json.loads(page.locator("#plan").input_value())["paths"][0]["points"])==3 and "Paths" in page.locator("#previewChanges").text_content()
    page.locator("#stageApply").click();assert not page.locator("#previewReview").is_visible()
    page.locator("#example").select_option("connected");page.wait_for_function("document.querySelector('#studyStatus').textContent.includes('Connected roadside inn')")
    page.locator("#hierarchyFilter").fill("inn-room");page.locator("#worldHierarchy button",has_text="inn-room").click()
    # The shared template's joined opening cannot be removed without also editing the connection.
    page.locator('#recordFields input[data-field="door_east"]').uncheck()
    page.locator("#previewRecord").click()
    page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Rejected')")
    assert canvas.get_attribute("data-edit-preview")=="false"
    assert len(json.loads(page.locator("#plan").input_value())["room_connections"])==1
    page.locator('#recordFields input[data-field="door_east"]').check()
    page.locator('#recordFields input[data-field="door_east_height"]').fill("2.5")
    page.locator("#previewRecord").click();page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert next(d for d in json.loads(page.locator("#plan").input_value())["room_templates"][0]["doors"] if d["side"]=="east")["height_m"]==2.5
    page.locator("#stageApply").click()
    saved=json.loads(page.locator("#plan").input_value())
    page.locator("#plan").fill("{invalid")
    page.locator("#restoreManifest").click();assert json.loads(page.locator("#plan").input_value())==saved
    rev=canvas.get_attribute("data-scene-revision")
    page.locator("#sceneFile").set_input_files({"name":"invalid.json","mimeType":"application/json","buffer":b"{}"})
    page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Rejected')")
    assert canvas.get_attribute("data-scene-revision")==rev and json.loads(page.locator("#plan").input_value())==saved
    page.locator("#sceneFile").set_input_files({"name":"scene.json","mimeType":"application/json","buffer":json.dumps(pick_scene).encode()})
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    assert json.loads(page.locator("#plan").input_value())==pick_scene
    page.locator("#stageCancel").click();assert json.loads(page.locator("#plan").input_value())==saved
    page.locator("#sceneFile").set_input_files({"name":"scene.json","mimeType":"application/json","buffer":json.dumps(pick_scene).encode()})
    page.wait_for_function("document.querySelector('#studyView').dataset.editPreview==='true'")
    page.locator("#stageApply").click();page.locator("#undoScene").click();page.wait_for_function("document.querySelector('#studyStatus').textContent.startsWith('Ready')")
    assert json.loads(page.locator("#plan").input_value())==saved
    assert not errors,errors
    page.screenshot(path="/tmp/atlas-worlds-study.png")
    browser.close()
print("Composition study: identical plan, both backends, multilevel structures, resolution and rejection passed")
