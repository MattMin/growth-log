"""Run against dev:mock only. All profiles live in disposable browser contexts."""
import os
from playwright.sync_api import expect, sync_playwright

BASE = 'http://127.0.0.1:3100'


def button(page, name):
    return page.get_by_role('button', name=name, exact=True)


def navigation(page):
    page.goto(BASE + '/__mock')
    page.evaluate("""() => {
      const rows = JSON.parse(localStorage.getItem('growth-log-records'));
      rows.push({...rows[0], recordName:'duplicate-test'});
      localStorage.setItem('growth-log-records', JSON.stringify(rows));
    }""")
    page.locator('.profile').first.click()
    page.locator('[data-metric="weight"]').click()
    button(page, '我的宝宝').click()
    sheet = page.locator('.switch-baby').first
    expect(sheet).to_be_visible()
    url = page.url
    page.go_back()
    expect(sheet).to_have_count(0)
    assert page.url == url
    page.go_forward()
    expect(sheet).to_be_visible()
    sheet.click()
    expect(sheet).to_have_count(0)
    page.locator('details summary').first.click()
    page.locator('details').get_by_text('删除', exact=True).first.click()
    button(page, '删除整条记录').click()
    expect(button(page, '确认删除')).to_be_visible()
    page.go_back()
    expect(button(page, '确认删除')).to_have_count(0)
    assert page.url == url
    page.get_by_role('tab', name='CDC', exact=True).click()
    page.wait_for_url('**/*standard=CDC')
    button(page, '我的宝宝').click()
    page.locator('.switch-baby').last.click()
    page.wait_for_url('**/mock-growth-threshold?measure=weight&standard=CDC')
    who = page.get_by_role('tab', name='WHO', exact=True)
    who.click()
    page.wait_for_url('**/mock-growth-threshold?measure=weight')
    page.reload()
    expect(who).to_have_attribute('aria-selected', 'true')
    page.go_back()
    page.wait_for_url('**/mock-growth-history?measure=weight&standard=CDC')
    expect(sheet).to_have_count(0)
    expect(page.get_by_role('tab', name='CDC', exact=True)).to_have_attribute('aria-selected', 'true')
    print('navigation, duplicate confirmation and standard OK')


def deletion(context, fallback):
    if fallback:
        context.add_init_script("Object.defineProperty(navigator, 'locks', {value: undefined})")
    page = context.new_page()
    page.goto(BASE + '/__mock')
    page.locator('.profile').first.click()
    button(page, '新增记录').click()
    page.get_by_placeholder('例 3.5').fill('10.23')
    # This tab misses the storage event, like a suspended browser.
    stale = context.new_page()
    stale.add_init_script("window.addEventListener('storage', e => e.stopImmediatePropagation(), true)")
    stale.goto(page.url.split('?')[0])
    button(stale, '新增记录').click()
    stale.get_by_placeholder('例 3.5').fill('10.24')
    other = context.new_page()
    other.goto(BASE + '/dashboard')
    button(other, '管理小禾（测试）').click()
    button(other, '删除').first.click()
    button(other, '确认删除').click()
    expect(other.locator('.profile')).to_have_count(1)
    page.wait_for_url(BASE + '/dashboard')
    expect(page.locator('.profile')).to_have_count(1)
    stale.bring_to_front()
    prompts = []
    stale.on('dialog', lambda d: (prompts.append(d.message), d.dismiss()))
    button(stale, '保存记录').click()
    expect(button(stale, '保存记录')).to_be_enabled()
    assert prompts and '未覆盖' in prompts[-1], prompts
    assert other.evaluate("""JSON.parse(localStorage.getItem('growth-log-records'))
        .every(r => r.babyId === 'mock-growth-threshold')""")
    print('deleted profile blocked, fallback =', fallback)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))
    for scenario in ('navigation', 'locks', 'fallback'):
        ctx = browser.new_context(is_mobile=True, has_touch=True, viewport={'width':414, 'height':884})
        ctx.set_default_timeout(12000)
        if scenario == 'navigation':
            navigation(ctx.new_page())
        else:
            deletion(ctx, scenario == 'fallback')
        ctx.close()
    browser.close()
