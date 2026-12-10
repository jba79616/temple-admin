import { describe, expect, it } from 'vitest'
import { CITIES, DISTRICTS, districtsOf, exactRegion, postalCode, postalCodeHint, postalCodeOfAddress, regionOptions, regionText, splitAddress } from './taiwan'

describe('taiwan districts', () => {
  it('covers all 22 cities and 368 townships', () => {
    expect(CITIES).toHaveLength(22)
    expect(Object.values(DISTRICTS).flat()).toHaveLength(368)
    expect(DISTRICTS['新北市']).toContain('三重區')
  })

  it('looks up the 3-digit postal code by city and district', () => {
    expect(postalCode('新北市', '三重區')).toBe('241')
    expect(postalCode('臺北市', '中正區')).toBe('100')
    expect(postalCode('基隆市', '中正區')).toBe('202')
    expect(postalCode('新竹市', '香山區')).toBe('300')
  })

  it('accepts 台 for 臺 and returns undefined when unknown', () => {
    expect(postalCode('台北市', '大安區')).toBe('106')
    expect(postalCode('雲林縣', '台西鄉')).toBe('636')
    expect(postalCode('新北市', '三重')).toBeUndefined()
    expect(postalCode(null, '三重區')).toBeUndefined()
    expect(postalCode('新北市', null)).toBeUndefined()
  })

  it('splits a free-text address the same way as the backend', () => {
    expect(splitAddress('台中市大里區向學路100巷7號4樓')).toEqual({ city: '臺中市', district: '大里區' })
    expect(splitAddress('412 台灣省台中縣大里市中興路二段816巷7號')).toEqual({ city: '臺中市', district: '大里區' })
    expect(splitAddress('嘉義市荖藤里忠孝路762號')).toEqual({ city: '嘉義市', district: undefined })
    expect(splitAddress('上海市復興中路1340弄1號')).toEqual({})
    expect(postalCodeOfAddress('新北市三重區重新路1號')).toBe('241')
    expect(postalCodeOfAddress('大里區中興路二段')).toBeUndefined()
  })
})

describe('city and district fields', () => {
  it('offers the districts of the chosen city only', () => {
    expect(districtsOf('臺北市')).toContain('大同區')
    expect(districtsOf(null)).toEqual([])
    expect(districtsOf('火星市')).toEqual([])
  })

  it('shows the postal code or asks to check the district name', () => {
    expect(postalCodeHint('臺北市', '大同區')).toBe('郵遞區號 103')
    expect(postalCodeHint('臺北市', '不存在區')).toBe('查無郵遞區號，請確認鄉鎮市區名稱')
    expect(postalCodeHint(null, '大同區')).toBe('查無郵遞區號，請確認鄉鎮市區名稱')
  })
})

describe('region autocomplete', () => {
  const labels = (q: string, limit?: number) => regionOptions(q, limit).map((o) => o.label)

  it('lists city + township pairs after one character, townships starting with it first', () => {
    expect(labels('元')[0]).toBe('雲林縣 元長鄉 655')
    expect(labels('長').slice(0, 2)).toEqual(['屏東縣 長治鄉 908', '臺東縣 長濱鄉 962'])
    expect(labels('長')).toContain('雲林縣 元長鄉 655')
    expect(labels('元長')).toEqual(['雲林縣 元長鄉 655'])
    expect(regionOptions('元長')[0]).toEqual({ city: '雲林縣', district: '元長鄉', postalCode: '655', label: '雲林縣 元長鄉 655' })
  })

  it('offers the city alone first when a city is typed, then its townships', () => {
    const options = regionOptions('雲林')
    expect(options[0]).toEqual({ city: '雲林縣', district: null, label: '雲林縣' })
    expect(options.slice(1, 3).map((o) => o.label)).toEqual(['雲林縣 斗南鎮 630', '雲林縣 大埤鄉 631'])
  })

  it('treats 台 as 臺, ignores spaces, and matches city+township typed together or the postal code', () => {
    expect(labels('台西')[0]).toBe('雲林縣 臺西鄉 636')
    expect(labels('台西')).toContain('臺中市 西區 403') // 依序出現的排在最後
    expect(labels('台北市')[0]).toBe('臺北市')
    expect(labels('臺東 長濱')).toEqual(['臺東縣 長濱鄉 962'])
    expect(labels('雲林元長')).toEqual(['雲林縣 元長鄉 655'])
    expect(labels('655')).toEqual(['雲林縣 元長鄉 655'])
    expect(labels('中正')).toEqual(['臺北市 中正區 100', '基隆市 中正區 202'])
  })

  it('returns nothing for blank or unknown text and respects the limit', () => {
    expect(regionOptions('  ')).toEqual([])
    expect(regionOptions('火星')).toEqual([])
    expect(regionOptions('區', 5)).toHaveLength(5)
  })

  it('shows and resolves the field text', () => {
    expect(regionText('雲林縣', '元長鄉')).toBe('雲林縣 元長鄉')
    expect(regionText('雲林縣', null)).toBe('雲林縣')
    expect(regionText(null, null)).toBe('')
    expect(exactRegion('台北市 大同區')).toMatchObject({ city: '臺北市', district: '大同區' })
    expect(exactRegion('雲林縣元長鄉655')).toMatchObject({ city: '雲林縣', district: '元長鄉' })
    expect(exactRegion('雲林縣')).toMatchObject({ city: '雲林縣', district: null })
    expect(exactRegion('元長')).toBeUndefined()
    expect(exactRegion('')).toBeUndefined()
  })
})
