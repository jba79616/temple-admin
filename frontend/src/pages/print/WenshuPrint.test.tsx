import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { WenshuSheet } from '../../api/types'
import { WENSHU } from './layout'
import { Sheet } from './WenshuPrint'

const person: WenshuSheet = {
  recordId: 11, memberId: 1, householdNumber: 3, baguaName: '制劍鋒', name: '林戶長', gender: 'M', ganzhi: '壬辰', leap: false, month: 12,
  day: 9, hour: '子', cityDistrict: '臺北市大安區', address: '復興南路一段120巷3號2樓',
}
const temple = { name: '無極聖殿', address: '雲林縣元長鄉內寮村好收路5-6號' }
const date = { year: '丙午', month: '十', day: '十九' }

function sheetText(p: WenshuSheet, t = temple) {
  return renderToStaticMarkup(<Sheet person={p} temple={t} ritual={date} petition={date} />).replace(/<[^>]+>/g, '')
}

describe('Sheet', () => {
  it('prints the lamp name in red between 制運 and 全消, and no separate birth boxes beside the address', () => {
    const markup = renderToStaticMarkup(<Sheet person={person} temple={temple} ritual={date} petition={date} />)
    const cell = markup.match(/<span data-bagua=""[^>]*>([^<]*)</)
    expect(cell?.[1]).toBe('制劍鋒')
    expect(cell?.[0]).toContain('color:#d0121b')
    expect(cell?.[0]).toContain('top:calc(var(--u) * 28.3)')
    expect(sheetText(person)).toContain('制運制劍鋒全消')
    expect(markup).toMatch(/top:calc\(var\(--u\) \* 33\)"[^>]*>全消</)
    expect(sheetText(person)).not.toMatch(/壬辰年十二月初九日子時壬辰/)
    expect(markup).not.toContain('屬龍')
    expect(markup).not.toContain('border-color:#bfbfbf')
    const empty = renderToStaticMarkup(<Sheet person={{ ...person, baguaName: null }} temple={temple} ritual={date} petition={date} />)
    expect(empty.match(/<span data-bagua=""[^>]*>([^<]*)</)?.[1]).toBe('')
    expect(empty.replace(/<[^>]+>/g, '')).toContain('制運全消')
  })

  it.each([['制劍鋒', 14], ['制喪門吊客', (4.2 * 13 * 0.9) / 5], ['補財庫', 14], ['制白虎', 14], ['剪刀板鐵掃帚', (4.2 * 13 * 0.9) / 6]])('sizes the lamp name %s to fit the gap before 全消', (name, pt) => {
    const markup = renderToStaticMarkup(<Sheet person={{ ...person, baguaName: name as string }} temple={temple} ritual={date} petition={date} />)
    const size = Number(markup.match(/<span data-bagua=""[^>]*font-size:([\d.]+)pt/)?.[1])
    expect(size).toBeCloseTo(pt as number, 5)
    expect(size * Array.from(name as string).length).toBeLessThanOrEqual(4.2 * 13 * 0.9 + 0.001)
    expect(28.3 + 4.2).toBeLessThanOrEqual(33)
  })

  it('prints the name again under 南無本師釋迦牟尼文佛, right before the 信士 line, in bold a little smaller than the body', () => {
    const text = sheetText(person)
    expect(text).toContain('南無本師釋迦牟尼文佛林戶長信士八卦制星移運轉運行')
    const markup = renderToStaticMarkup(<Sheet person={person} temple={temple} ritual={date} petition={date} />)
    const name = markup.match(/<span data-buddha-name=""[^>]*>/)?.[0] ?? ''
    expect(name).toContain('font-bold')
    expect(name).toContain('font-size:12pt')
    expect(sheetText({ ...person, name: '王明', gender: 'F' })).toContain('文佛王　明信女八卦')
  })

  it.each([['歐陽美玲', 12], ['張簡阿嬌好', 12], ['潮震瑞好股份有限公司', (6.5 * 13) / 10]])(
    'fits the name %s under 文佛 between depth 10.6 and 17.1, shrinking long names',
    (name, pt) => {
      const markup = renderToStaticMarkup(<Sheet person={{ ...person, name }} temple={temple} ritual={date} petition={date} />)
      const span = markup.match(/<span data-buddha-name=""[^>]*style="([^"]*)"/)?.[1] ?? ''
      const size = Number(span.match(/font-size:([\d.]+)pt/)?.[1])
      expect(size).toBeCloseTo(pt as number, 5)
      expect(size * Array.from(name as string).length).toBeLessThanOrEqual(6.5 * 13 + 0.001)
      expect(span).toContain('top:calc(var(--u) * 10.6)')
      expect(span).toContain('height:calc(var(--u) * 6.5)')
    },
  )

  it('prints only 信士 for a man and only 信女 for a woman', () => {
    const man = sheetText(person)
    expect(man).toContain('植福延生信士林戶長流庚')
    expect(man).toContain('信士八卦制星移運轉運行')
    expect(man).not.toContain('信女')
    const woman = sheetText({ ...person, gender: 'F' })
    expect(woman).toContain('植福延生信女林戶長流庚')
    expect(woman).toContain('信女八卦制星移運轉運行')
    expect(woman).not.toContain('信士')
  })

  it('prints the address one full-width space after 中華民國, without the province', () => {
    const text = sheetText(person)
    expect(text).toContain('中華民國　臺北市大安區復興南路一段一二〇巷三號二樓')
    expect(sheetText({ ...person, cityDistrict: '雲林縣元長鄉', address: '內寮村好收路5-6號' })).toContain('中華民國　雲林縣元長鄉內寮村')
    expect(text).not.toContain('臺灣省')
  })

  it('signs with the configured temple name and its address in Chinese numerals', () => {
    expect(sheetText(person, { name: '順天宮', address: '臺南市中西區民族路2段12-3號' })).toContain('順天宮　臺南市中西區民族路二段一二之三號全體主任委員敬上')
  })

  it('leaves the signature blank when the temple settings are empty', () => {
    const text = sheetText(person, { name: '', address: '' })
    expect(text).toMatch(/稽首頓首叩全體主任委員敬上$/)
    expect(sheetText(person, { name: '順天宮', address: '' })).toMatch(/稽首頓首叩順天宮全體主任委員敬上$/)
  })

  it('prints the corrected fixed text', () => {
    const text = sheetText(person)
    for (const phrase of ['聖德巍峨　', '延生整斗', '神功叵測', '植福延生', '一泗天下', '延禧', '延壽', '經筵', '凶曜強侵', '坎坷', '慧眼、垂青恩准', '壽命延長', '地官赦罪、水官解厄、南斗', '北斗水神', '暨閤家人等稽首']) {
      expect(text).toContain(phrase)
    }
    expect(text).not.toMatch(/廷|峩|巨測|一四天下|筳|恐曜|坎柯|重青|恩準|水官　|比斗|合家/)
  })

  it('prints the deity names and spacing measured from the shrine\'s own sheet', () => {
    const markup = renderToStaticMarkup(<Sheet person={person} temple={temple} ritual={date} petition={date} />)
    const at = (text: string) => markup.match(new RegExp(`top:calc\\(var\\(--u\\) \\* ([\\d.]+)\\)"[^>]*>${text}<`))?.[1]
    expect([at('南無無極老祖'), at('玉皇祖太'), at('南斗星君'), at('北斗星君')]).toEqual(['0', '7.1', '12.8', '18.3'])
    expect([at('玄天上帝'), at('北極真武大天尊')]).toEqual(['0', '5.2'])
    expect(at('三光之下、難免褻瀆於聖賢身五濁之中、不無招障之過咎、以致命運乖蹇凶曜強侵連年')).toBe('1')
    expect(at('坎坷累歲迍遭獨犯')).toBe('1')
    expect(sheetText(person)).not.toMatch(/南北斗星君|帝真武|祖太　南/)
  })

  it('spreads the 16mm the birth boxes left over the 36 gaps between the 37 lines', () => {
    expect(WENSHU.columnGap * 36).toBeCloseTo(16)
    const markup = renderToStaticMarkup(<Sheet person={person} temple={temple} ritual={date} petition={date} />)
    expect(markup).toContain(`--gap:${WENSHU.columnGap}mm`)
    expect(markup).toContain('line-height:calc(1.3em + var(--gap))')
  })

  it('adds the 頓號 the shrine\'s sheet has, keeping our corrected wording', () => {
    const text = sheetText(person)
    expect(text).toContain('三光之下、難免褻瀆於聖賢身五濁之中、不無招障之過咎、以致命運乖蹇凶曜強侵連年')
    expect(text).toContain('伏懇聖心保赤慧眼、垂青恩准、驅凶降吉、散禍臻祥、元辰振作、運限開通、民康物阜、國泰家寧、男添百福、女納千祥、閤家感德百叩')
    expect(text).toContain('惟願身家康泰、命運亨通、吉星高照於命宮、凶曜遠離於運內')
    expect(text.match(/、/g)).toHaveLength(28) // 原有 14 個（佛光普照那段）加照片的 14 個
  })

  it('shrinks a long 天運 part so it ends before the fixed 年', () => {
    const markup = renderToStaticMarkup(<Sheet person={person} temple={temple} ritual={date} petition={{ ...date, year: '中華民國一百一十五' }} />)
    const pt = Number(markup.match(/font-size:([\d.]+)pt[^>]*>中華民國一百一十五</)?.[1])
    expect(pt * 9).toBeLessThanOrEqual(3.5 * 13)
    expect(markup).toMatch(/font-size:15pt[^>]*>十</)
  })
})
