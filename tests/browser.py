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
    page.locator("#right").click();page.locator("#home").click()
    page.screenshot(path="/tmp/atlas-worlds-foundation.png")
    page.set_viewport_size({"width":390,"height":844})
    page.wait_for_function("document.querySelector('#view').clientWidth>300")
    assert page.locator('[data-mode="add"]').is_visible()
    assert not errors,errors
    browser.close()
print("Independent volumetric workspace: pointer sculpt, cancel, undo/redo, carve, rotate and responsive layout passed")
