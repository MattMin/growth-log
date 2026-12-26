"""Isolated Chromium, using only the two fictional fixtures.

Build with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY set to empty
strings, then run the local mock server against the production build for SW tests:
sed 's/dev: true/dev: false/' scripts/dev-mock.mjs | NODE_ENV=production node --input-type=module
Run python tests/p1_mock.py with Playwright. Optional CHROMIUM_PATH, SCREENSHOT_DIR.
"""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


def check(page):
    page.set_default_timeout(12000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:3100/__mock')
    button = lambda name: page.get_by_role('button', name=name, exact=True)
    tab = lambda name: page.get_by_role('tab', name=name, exact=True)
    out = page.locator('.plot-tools output')
    cdp = page.context.new_cdp_session(page)

    def touch(kind, *points):
        cdp.send('Input.dispatchTouchEvent', {'type': 'touch' + kind, 'touchPoints': [
            {'x': x, 'y': y, 'id': i + 1} for i, (x, y) in enumerate(points)]})

    def capture(name):
        if folder := os.getenv('SCREENSHOT_DIR'):
            page.screenshot(path=Path(folder) / (name + '.png'), animations='disabled')

    page.locator('.profile').first.click()
    page.locator('[data-metric="weight"]').click()
    page.locator('.plot canvas').wait_for()
    page.wait_for_timeout(400)
    box = page.locator('.plot').bounding_box()
    x, y = box['x'] + box['width']/2, box['y'] + box['height']/2
    touch('Start', (x - 45, y))
    page.wait_for_timeout(430)
    expect(out).to_contain_text('kg')
    initial = out.inner_text()
    touch('Move', (x + 40, y))
    touch('End')
    expect(out).not_to_have_text(initial)
    capture('P1-01-curve')
    button('上一条测量').click()
    current = out.inner_text()
    page.keyboard.press('ArrowRight')
    expect(out).not_to_have_text(current)
    button('重置视图').click()
    touch('Start', (x - 40, y), (x + 40, y))
    for dx in range(50, 104, 10):
        touch('Move', (x - dx, y), (x + dx, y))
    touch('End')
    expect(out).to_contain_text('平移')
    page.wait_for_timeout(180)
    before = page.locator('canvas').screenshot()
    touch('Start', (x, y))
    touch('Move', (x + 60, y))
    touch('End')
    page.wait_for_timeout(180)
    assert before != page.locator('canvas').screenshot()
    capture('P1-02-zoom')
    button('重置视图').click()
    expect(out).to_contain_text('双指')
    button('放大时间轴').click()
    expect(out).to_contain_text('平移')
    button('重置视图').click()
    button('查看全部').click()
    touch('Start', (x, y))
    for dy in range(15, 120, 15):
        touch('Move', (x, y - dy))
    touch('End')
    page.wait_for_function('scrollY > 0')
    page.wait_for_timeout(400)
    page.evaluate('scrollTo(0,0)')
    print('long press, drag, pinch, pan, reset, keyboard and vertical scroll OK')

    tab('BMI').click()
    tab('CDC').click()
    expect(page.locator('.bmi-help')).to_contain_text('24 月龄')
    expect(page.locator('.chart-heading')).to_contain_text('未满 2 岁')
    capture('P1-03-CDC')
    page.set_viewport_size({'width': 320, 'height': 680})
    expect(page.locator('.plot-tools')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    capture('P1-10-narrow')
    page.set_viewport_size({'width': 414, 'height': 884})
    button('切换 WHO').click()
    expect(tab('WHO')).to_have_attribute('aria-selected', 'true')
    expect(page.locator('.bmi-help')).to_have_count(0)
    expect(page.locator('.chart-heading')).to_contain_text('P')
    button('返回成长概览').click()
    button('全部记录').wait_for()
    button('分享成长概览').click()
    preview = page.locator('.overview-preview')
    expect(preview).to_be_visible()
    page.wait_for_function("document.querySelector('.overview-preview')?.naturalWidth === 1260")
    capture('P1-04-share')
    with page.expect_download() as download:
        button('保存图片').click()
    if folder := os.getenv('SCREENSHOT_DIR'):
        download.value.save_as(Path(folder) / 'P1-05-card.png')
    button('关闭').click()
    button('选项').click()
    expect(page.get_by_role('dialog')).to_contain_text('本机记录 · 上次读取')
    capture('P1-06-status')
    button('切换到深色模式').click()
    button('关闭').click()
    button('分享成长概览').click()
    old = preview.get_attribute('src')
    page.get_by_label('隐藏名字').check()
    expect(preview).not_to_have_attribute('src', old)
    expect(preview).to_be_visible()
    capture('P1-07-private')
    with page.expect_download() as private:
        button('保存图片').click()
    if folder := os.getenv('SCREENSHOT_DIR'):
        private.value.save_as(Path(folder) / 'P1-11-private-card.png')
    button('关闭').click()
    print('BMI fallback, named and private share, local read status OK')

    page.wait_for_function('!!navigator.serviceWorker.controller')
    paths = page.evaluate("""async () => {
        const paths = [];
        for (const key of await caches.keys()) {
          for (const req of await (await caches.open(key)).keys()) paths.push(new URL(req.url).pathname);
        }
        return paths;
    }""")
    assert paths == ['/offline.html'], paths
    page.context.set_offline(True)
    expect(page.locator('.network-note')).to_contain_text('离线')
    capture('P1-08-disconnected')
    cold = page.context.new_page()
    cold.goto('http://127.0.0.1:3100/dashboard')
    expect(cold.get_by_text('暂时无法连接')).to_be_visible()
    cold.close()
    page.reload(wait_until="domcontentloaded")
    expect(page.get_by_text('暂时无法连接')).to_be_visible()
    assert '小禾' not in page.content()
    capture('P1-09-offline')
    page.context.set_offline(False)
    button('重新加载').click()
    button('全部记录').wait_for()
    page.locator('[data-metric="weight"]').click()
    button('上一条测量').click()
    expect(out).to_contain_text('9.52')
    page.locator('.row.stat').nth(1).click()
    button('删除整条记录').click()
    button('确认删除').click()
    expect(page.locator('.record-notice')).to_have_text('记录已删除')
    expect(out).to_contain_text('9.52')
    page.locator('.row.stat').first.click()
    button('删除整条记录').click()
    button('确认删除').click()
    expect(out).to_contain_text('长按')
    assert not errors, errors
    print('offline fallback, cache allowlist, reconnect OK')


with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    context = browser.new_context(viewport={'width': 414, 'height': 884}, is_mobile=True,
                           has_touch=True, device_scale_factor=1, color_scheme="light")
    check(context.new_page())
    browser.close()
