import { describe, expect, it } from 'vitest'
import type { HouseholdDetail, HouseholdSummary, MemberView } from '../api/types'
import { birthPreview, ganzhiOptions, ganzhiRocYears, hasInvalidGanzhi, HOUR_CHOICES, hourRange, parseHour, isMemberDirty, isMemberSavable, moveConfirmText, moveTargets, otherMembers, savedMemberMessage, toMemberInput, withBirthMonth, zodiacOf } from './member'

const member = (over: Partial<MemberView> = {}): MemberView => ({
  id: 1, householdId: 10, name: '王小明', gender: 'M', head: false, sortOrder: 1, city: null, district: null, address: null, phone: null,
  birthGanzhi: null, birthBranch: null, birthMonth: null, birthMonthIsLeap: false, birthDay: null, birthHourBranch: null,
  zodiac: null, taisui: null, birthText: '', deleted: false, ...over,
})

const summary = (id: number, headName: string | null = '戶長'): HouseholdSummary =>
  ({ id, householdNumber: 100 + id, headName, cityDistrict: '', address: null, memberCount: 1, lanternCount: 0, phone: null, matchNote: null })

describe('member form', () => {
  it('copies only editable fields into the form', () => {
    const input = toMemberInput(member({ birthGanzhi: '甲子', birthMonth: 3, birthMonthIsLeap: true, birthDay: 5, birthHourBranch: '午', zodiac: '鼠' }))
    expect(input).toEqual({ name: '王小明', gender: 'M', city: null, district: null, address: null, phone: null, birthGanzhi: '甲子',
      birthMonth: 3, birthMonthIsLeap: true, birthDay: 5, birthHourBranch: '午' })
  })

  it('is dirty only when a field differs from the saved member', () => {
    const m = member()
    expect(isMemberDirty(null, m)).toBe(false)
    expect(isMemberDirty(toMemberInput(m), null)).toBe(false)
    expect(isMemberDirty(toMemberInput(m), m)).toBe(false)
    expect(isMemberDirty({ ...toMemberInput(m), name: '王大明' }, m)).toBe(true)
  })

  it('flags a non-empty ganzhi that is not one of the sixty', () => {
    expect(hasInvalidGanzhi({ name: 'a', birthGanzhi: null })).toBe(false)
    expect(hasInvalidGanzhi({ name: 'a', birthGanzhi: '' })).toBe(false)
    expect(hasInvalidGanzhi({ name: 'a', birthGanzhi: '甲子' })).toBe(false)
    expect(hasInvalidGanzhi({ name: 'a', birthGanzhi: '甲丑' })).toBe(true)
  })

  it('saves only a dirty form with a name and a valid ganzhi', () => {
    expect(isMemberSavable({ name: '王小明', birthGanzhi: '甲子' }, true)).toBe(true)
    expect(isMemberSavable({ name: '王小明', birthGanzhi: '甲子' }, false)).toBe(false)
    expect(isMemberSavable({ name: '  ', birthGanzhi: null }, true)).toBe(false)
    expect(isMemberSavable({ name: '王小明', birthGanzhi: '甲丑' }, true)).toBe(false)
  })
})

describe('birth month field', () => {
  it('keeps the leap flag while a month is set and clears it with the month', () => {
    expect(withBirthMonth({ name: 'a', birthMonth: 3, birthMonthIsLeap: true }, '4')).toEqual({ name: 'a', birthMonth: 4, birthMonthIsLeap: true })
    expect(withBirthMonth({ name: 'a', birthMonth: 3, birthMonthIsLeap: true }, '')).toEqual({ name: 'a', birthMonth: null, birthMonthIsLeap: false })
  })
})

describe('member check panel', () => {
  it('derives the zodiac from a valid ganzhi branch', () => {
    expect(zodiacOf('甲子')).toBe('鼠')
    expect(zodiacOf('癸亥')).toBe('豬')
    expect(zodiacOf('甲丑')).toBe('—')
    expect(zodiacOf('')).toBe('—')
    expect(zodiacOf(null)).toBe('—')
  })

  it('prints blank birth fields as 吉', () => {
    expect(birthPreview({ name: 'a' })).toBe('吉年 吉月 吉日 吉時 生')
    expect(birthPreview({ name: 'a', birthGanzhi: '甲子', birthMonth: 2, birthMonthIsLeap: true, birthDay: 9, birthHourBranch: '子' }))
      .toBe('甲子年 閏2月 9日 子時 生')
  })

  it('mentions taisui only when the saved member clashes', () => {
    expect(savedMemberMessage(member({ zodiac: '鼠', taisui: '正沖' }))).toBe('已儲存。生肖 鼠，正沖，矩陣會提示太歲燈。')
    expect(savedMemberMessage(member())).toBe('已儲存。生肖 —，不犯太歲。')
  })
})

describe('member delete and move', () => {
  it('lists the other members of the household', () => {
    const me = member({ id: 1 })
    const household = { members: [me, member({ id: 2, name: '王二' })] } as HouseholdDetail
    expect(otherMembers(household, me).map((m) => m.id)).toEqual([2])
  })

  it('drops the current household from move targets', () => {
    expect(moveTargets([summary(10), summary(11)], 10).map((h) => h.id)).toEqual([11])
  })

  it('confirms the move with the target household', () => {
    expect(moveConfirmText(member(), summary(11, null))).toBe('把 王小明 移到戶 111 ？今年已安的燈會跟著過去，歷年紀錄保留。')
  })
})

describe('hour of birth typed on the keyboard', () => {
  it('accepts the earthly branch with or without 時, and blank or 吉 for unknown', () => {
    expect(parseHour('子')).toBe('子')
    expect(parseHour(' 亥時 ')).toBe('亥')
    expect(parseHour('')).toBeNull()
    expect(parseHour('吉')).toBeNull()
    expect(parseHour('吉時')).toBeNull()
  })

  it('turns a clock hour into the branch, 23 and 0 both being 子', () => {
    expect(['23', '0', '00:30'].map(parseHour)).toEqual(['子', '子', '子'])
    expect(['1', '2', '3', '5:30', '13', '13點', '22'].map(parseHour)).toEqual(['丑', '丑', '寅', '卯', '未', '未', '亥'])
  })

  it('rejects what it cannot read', () => {
    expect(parseHour('24')).toBeUndefined()
    expect(parseHour('甲')).toBeUndefined()
    expect(parseHour('子丑')).toBeUndefined()
    expect(parseHour('ㄗ')).toBeUndefined()
  })

  it('shows the clock range of a branch', () => {
    expect(hourRange('子')).toBe('23–1 點')
    expect(hourRange('丑')).toBe('1–3 點')
    expect(hourRange('亥')).toBe('21–23 點')
    expect(hourRange('甲')).toBe('')
  })
})

describe('ganzhi dropdown', () => {
  it('lists the six years of a stem or the five of a branch in sexagenary order', () => {
    expect(ganzhiOptions('甲')).toEqual(['甲子', '甲戌', '甲申', '甲午', '甲辰', '甲寅'])
    expect(ganzhiOptions('子')).toEqual(['甲子', '丙子', '戊子', '庚子', '壬子'])
    expect(ganzhiOptions(' 癸 ')).toHaveLength(6)
  })

  it('two characters match exactly, and nonsense or blank lists nothing', () => {
    expect(ganzhiOptions('丙午')).toEqual(['丙午'])
    expect(ganzhiOptions('甲丑')).toEqual([])
    expect(ganzhiOptions('天')).toEqual([])
    expect(ganzhiOptions('')).toEqual([])
  })

  it('shows the two latest ROC years of that ganzhi', () => {
    expect(ganzhiRocYears('甲子', 2026)).toBe('民國 73、13 年')
    expect(ganzhiRocYears('丙午', 2026)).toBe('民國 115、55 年')
    expect(ganzhiRocYears('丁未', 2026)).toBe('民國 56 年')
    expect(ganzhiRocYears('甲丑', 2026)).toBe('')
  })

  it('offers all twelve hours plus 吉', () => {
    expect(HOUR_CHOICES).toHaveLength(13)
    expect(HOUR_CHOICES.at(-1)).toBeNull()
  })
})
