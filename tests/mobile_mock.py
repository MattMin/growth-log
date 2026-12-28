"""Run npm run dev:mock, then python tests/mobile_mock.py with Playwright + Chromium.
Optional CHROMIUM_PATH and SCREENSHOT_DIR select a browser binary and output directory.
"""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright


def check(page):
    page.set_default_timeout(10000)
    page.goto('http://127.0.0.1:3100/__mock', timeout=90000)
    button = lambda name: page.get_by_role('button', name=name, exact=True)
    tab = lambda name: page.get_by_role('tab', name=name, exact=True)
    dialog = page.get_by_role('dialog')
    notice = page.locator('.record-notice')
    errors, prompts = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def capture(name):
        if folder := os.getenv('SCREENSHOT_DIR'):
            page.screenshot(path=Path(folder) / (name + '.png'), animations='disabled')

    def drag(distance):
        box = page.locator('.sheet-handle').bounding_box()
        x, y = box['x'] + box['width']/2, box['y'] + 10
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x, y + distance, steps=6)
        page.mouse.up()

    def prompt(event):
        prompts.append(event.message)
        event.dismiss()

    page.on('dialog', prompt)
    page.locator('.profile').first.click(timeout=60000)
    button('全部记录').wait_for(timeout=60000)
    capture('01-overview')
    button('全部记录').click()
    expect(page.locator('.row.stat')).to_have_count(24)
    assert '?view=list&measure=weight' in page.url
    page.evaluate('scrollTo(0, 500)')
    page.wait_for_function('scrollY === 500')
    # Trigger without Playwright scrolling the tab back into view.
    tab('身高').evaluate('(node) => node.click()')
    expect(page.locator('.row.stat')).to_have_count(4)
    page.go_back()
    expect(page.locator('.row.stat')).to_have_count(24)
    page.wait_for_function('scrollY === 500')
    capture('02-back')
    page.go_forward()
    expect(page.locator('.row.stat')).to_have_count(4)
    button('返回成长概览').click()
    button('全部记录').wait_for()
    assert '?' not in page.url
    page.locator('[data-metric="weight"]').click()
    button('查看全部').click()
    expect(page.locator('.row.stat')).to_have_count(24)
    tab('身高').click()
    expect(tab('身高')).to_have_attribute('aria-selected', 'true')
    page.go_back()
    expect(page.locator('.row.stat')).to_have_count(24)
    capture('03-chart')
    button('返回成长概览').click()
    button('全部记录').wait_for()
    print('history OK')

    button('新增记录').click()
    dialog.wait_for()
    page.wait_for_timeout(300)
    drag(60)
    expect(dialog).to_be_visible()
    page.wait_for_timeout(220)
    drag(100)
    expect(dialog).to_have_count(0)
    assert not prompts
    page.go_forward()
    expect(dialog).to_be_visible()
    page.go_back()
    expect(dialog).to_have_count(0)
    button('新增记录').click()
    field = page.get_by_placeholder('例 3.5')
    field.fill('10.25')
    page.wait_for_timeout(650)
    capture('04-form')
    button('关闭').click()
    page.keyboard.press('Escape')
    drag(110)
    expect(field).to_have_value('10.25')
    page.go_back()
    expect(field).to_have_value('10.25')
    assert len(prompts) == 4, prompts
    page.set_viewport_size({'width': 414, 'height': 420})
    field.focus()
    expect(button('保存记录')).to_be_in_viewport(ratio=1)
    capture('05-short')
    page.set_viewport_size({'width': 414, 'height': 884})
    page.evaluate("""() => {
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function() {
        Storage.prototype.setItem = save;
        throw new Error('simulated quota error');
      };
    }""")
    with page.expect_event('dialog'):
        button('保存记录').click()
    assert '保存失败' in prompts[-1]
    expect(notice).to_be_empty()
    expect(field).to_have_value('10.25')
    button('保存记录').click()
    expect(notice).to_have_text('记录已添加')
    expect(page.locator('.last .row').first).to_contain_text('10.25')
    capture('06-saved')
    page.locator('.last .row').first.click()
    field.fill('11')
    page.keyboard.press('Escape')
    assert '未保存' in prompts[-1]
    expect(field).to_have_value('11')
    field.fill('10.25')
    button('关闭').click()
    expect(dialog).to_have_count(0)
    page.locator('.last .row').first.click()
    field.fill('10.5')
    button('保存记录').click()
    expect(notice).to_have_text('记录已更新')
    expect(page.locator('.last .row').first).to_contain_text('10.5')
    page.locator('.last .row').first.click()
    button('删除整条记录').click()
    button('确认删除').click()
    expect(notice).to_have_text('记录已删除')
    expect(page.locator('.last .row').first).not_to_contain_text('10.5')
    print('mutations OK')

    # Hold an actual shared Panel in its busy state until all close paths are tried.
    page.evaluate('''() => {
      const encode = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function(...args) {
        window.finishEncoding = () => encode.apply(this, args);
      };
    }''')
    button('分享成长概览').click()
    expect(button('关闭')).to_be_disabled()
    page.keyboard.press('Escape')
    page.wait_for_timeout(300)
    drag(110)
    expect(dialog).to_be_visible()
    page.wait_for_function('!!window.finishEncoding', timeout=30000)
    page.evaluate('finishEncoding()')
    button('关闭').click()
    expect(dialog).to_have_count(0)
    print('busy OK')

    button('选项').click()
    button('切换到深色模式').click()
    button('关闭').click()
    expect(notice).to_be_empty()
    capture('07-dark')
    button('我的宝宝').click()
    button('管理宝宝').click()
    page.locator('.metrics a[href$="measure=height"]').last.click()
    expect(tab('身高')).to_have_attribute('aria-selected', 'true')
    assert 'mock-growth-threshold?measure=height' in page.url
    button('返回成长概览').click()
    button('全部记录').wait_for()
    assert '?' not in page.url
    page.set_viewport_size({'width': 1200, 'height': 900})
    page.emulate_media(reduced_motion='reduce')
    button('新增记录').focus()
    page.keyboard.press('Enter')
    expect(dialog).to_be_visible()
    expect(page.locator('.sheet-handle')).to_be_hidden()
    field.fill('8.5')
    page.remove_listener('dialog', prompt)
    page.once('dialog', lambda event: event.accept())
    page.keyboard.press('Escape')
    expect(dialog).to_have_count(0)
    expect(button('新增记录')).to_be_focused()
    assert not errors, errors
    print('shortcut OK')


with sync_playwright() as driver:
    browser = driver.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    check(browser.new_page(viewport={'width': 414, 'height': 884}, is_mobile=True,
                           has_touch=True, device_scale_factor=1, color_scheme='light'))
    browser.close()
