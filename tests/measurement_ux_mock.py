"""Only use the isolated /__mock runner with synthetic profiles."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as w:
    browser = w.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    p = browser.new_page(viewport={'width': 414, 'height': 884}, is_mobile=True, has_touch=True)
    p.set_default_timeout(8000)
    errors = []
    p.on('pageerror', lambda e: errors.append(str(e)))

    def click(label):
        p.get_by_role('button', name=label, exact=True).click()

    def capture(label):
        p.wait_for_timeout(500)
        if folder := os.getenv('SCREENSHOT_DIR'):
            p.screenshot(path=Path(folder)/(label+'.png'))

    def rows():
        return p.evaluate("""JSON.parse(localStorage.getItem('growth-log-records'))
            .filter(r => r.babyId === 'mock-growth-history')""")

    p.goto('http://127.0.0.1:3100/__mock')
    p.locator('.profile').first.click()
    weight = p.locator('[data-metric="weight"]')
    expect(weight).to_contain_text('+0.12 kg · 14 天')
    capture('overview')
    for metric in ('height', 'headCircumference', 'bmi', 'weight'):
        p.locator(f'[data-metric="{metric}"] .num').tap()
        expect(p.locator('.chart .plot').first).to_be_visible()
        assert 'measure=' + metric in p.url
        if metric != 'weight':
            p.go_back()
    p.locator('.chart .rank-help').click()
    dialog = p.get_by_role('dialog')
    expect(dialog).to_contain_text('WHO')
    capture('rank')
    p.go_back()
    expect(dialog).to_have_count(0)
    p.go_back()
    expect(weight).to_be_visible()
    click('新增记录')
    day = rows()[-1]['date']
    p.locator('input[type=date]').fill(day)
    expect(dialog).to_contain_text('推荐')
    expect(dialog).to_contain_text('请选择补充已有记录或新增一次测量')
    expect(p.get_by_role('button', name='保存记录')).to_be_disabled()
    p.get_by_text('补充第', exact=False).first.click()
    expect(p.get_by_placeholder('例 3.5')).to_have_attribute('readonly', '')
    p.get_by_placeholder('例 50.0').fill('81')
    capture('supplement')
    click('保存补充')
    expect(dialog).to_have_count(0)
    assert len(rows()) == 24 and rows()[-1]['weight'] == 9.52 and rows()[-1]['height'] == 81
    expect(p.locator('[data-metric=bmi]')).to_contain_text('14.5')
    click('新增记录')
    p.locator('input[type=date]').fill(day)
    p.get_by_text('新增一次测量', exact=True).click()
    p.get_by_placeholder('例 3.5').fill('95.2')
    prompts = []
    p.once('dialog', lambda d: (prompts.append(d.message), d.dismiss()))
    click('新增测量')
    assert prompts and '小数点' in prompts[-1] and len(rows()) == 24
    p.once('dialog', lambda d: d.accept())
    click('新增测量')
    expect(dialog).to_have_count(0)
    assert len(rows()) == 25
    expect(weight.locator('.num')).to_contain_text('95.2')
    expect(weight).to_contain_text('+85.68 kg · 同日')
    p.reload()
    expect(weight).to_contain_text('+85.68 kg · 同日')
    print('supplement, new measurement and confirmation OK')
    p.goto('http://127.0.0.1:3100/dashboard/baby/mock-growth-threshold?view=list&measure=weight')
    click('新增记录')
    full_day = p.evaluate("""JSON.parse(localStorage.getItem('growth-log-records'))
        .find(r => r.recordName === 'mock-growth-threshold-4').date""")
    p.locator('input[type=date]').fill(full_day)
    expect(dialog).to_contain_text('将新增一次测量')
    expect(dialog.get_by_role('radio')).to_have_count(0)
    p.get_by_placeholder('例 3.5').fill('7.5')
    expect(p.get_by_role('button', name='新增测量', exact=True)).to_be_enabled()
    p.once('dialog', lambda d: d.accept())
    click('关闭')
    expect(dialog).to_have_count(0)
    first = p.locator('.record-wrap .stat').first
    first.focus()
    first.press('Shift+F10')
    click('删除')
    expect(dialog).to_contain_text('头围')
    capture('delete')
    expect(p.get_by_role('button', name='确认删除')).to_have_count(0)
    click('删除整条记录')
    expect(p.get_by_role('button', name='确认删除')).to_be_visible()
    click('返回选择')
    expect(p.get_by_role('button', name='确认删除')).to_have_count(0)
    click('仅移除体重，保留其他测量')
    expect(dialog).to_have_count(0)
    saved = p.evaluate("""JSON.parse(localStorage.getItem('growth-log-records'))
        .find(r => r.recordName === 'mock-growth-threshold-4')""")
    assert 'weight' not in saved and saved['height'] == 67 and saved['headCircumference'] == 41
    print('partial deletion OK')
    p.goto('http://127.0.0.1:3100/dashboard/baby/mock-growth-history?measure=height')
    for label in ('近3个月', '近6个月', '近1年', '全部'):
        click(label)
        expect(p.get_by_role('button', name=label, exact=True)).to_have_attribute('aria-pressed','true')
    click('近3个月')
    click('新增记录')
    p.get_by_placeholder('例 50.0').fill('82')
    click('保存记录')
    expect(dialog).to_have_count(0)
    expect(p.get_by_role('button', name='近3个月')).to_have_attribute('aria-pressed', 'true')
    expect(p.locator('.point-bubble')).to_contain_text('82.0')
    expect(p.locator('.point-bubble')).to_have_count(0)
    click('上一条测量')
    expect(p.locator('.stat[aria-current=true]')).to_contain_text('82.0')
    click('上一条测量')
    active = p.locator('.stat[aria-current=true]')
    expect(active).to_contain_text(day)
    capture('curve')
    for _ in range(4):
        click('上一条测量')
    expect(active).to_contain_text(rows()[0]['date'])
    click('回到最新')
    expect(active).to_contain_text('82.0')
    click('重置视图')
    expect(active).to_have_count(0)
    p.set_viewport_size({'width': 320, 'height': 680})
    assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not errors, errors
    print('range, older point and reset OK')
    browser.close()
