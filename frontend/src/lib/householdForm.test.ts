import { describe, expect, it } from 'vitest'
import type { HouseholdDetail, MemberView } from '../api/types'
import { householdLabel, isBlankMember, NEW_MEMBER, newHouseholdMembers, toHouseholdForm } from './householdForm'

const detail = (over: Partial<HouseholdDetail> = {}): HouseholdDetail => ({
  id: 1, householdNumber: 42, city: '臺北市', district: '大同區', address: null, phone: null, contactNote: null, notes: null, douHeadName: null,
  year: 2026, members: [], records: [], deletedMembers: [], headName: null, deletedAt: null, deleteReason: null, ...over,
})

describe('household form', () => {
  it('turns missing text fields into empty inputs but keeps city and district', () => {
    expect(toHouseholdForm(detail({ district: null })))
      .toEqual({ city: '臺北市', district: null, address: '', phone: '', contactNote: '', notes: '', douHeadName: '' })
    expect(toHouseholdForm(detail({ address: '重慶北路1號', phone: '02', contactNote: 'LINE', notes: '備', douHeadName: '黃蔡淑娟' })))
      .toEqual({ city: '臺北市', district: '大同區', address: '重慶北路1號', phone: '02', contactNote: 'LINE', notes: '備', douHeadName: '黃蔡淑娟' })
  })

  it('labels the household by number and head name', () => {
    const members = [{ name: '王二', head: false }, { name: '王大', head: true }] as MemberView[]
    expect(householdLabel(detail({ members }))).toBe('戶 42 王大')
    expect(householdLabel(detail())).toBe('戶 42 ')
  })
})

describe('new household with several members', () => {
  const person = (name: string, over = {}) => ({ ...NEW_MEMBER, name, ...over })

  it('makes the first person the head and keeps the rest in order', () => {
    expect(newHouseholdMembers([person('王大'), person('王二'), person('王三', { birthGanzhi: '甲子' })])).toEqual({
      ok: true, head: person('王大'), others: [person('王二'), person('王三', { birthGanzhi: '甲子' })],
    })
  })

  it('skips untouched blank members left by an extra click', () => {
    expect(isBlankMember(NEW_MEMBER)).toBe(true)
    expect(isBlankMember({ ...NEW_MEMBER, gender: 'F' })).toBe(true)
    expect(isBlankMember({ ...NEW_MEMBER, birthMonth: 3 })).toBe(false)
    expect(newHouseholdMembers([person('王大'), NEW_MEMBER])).toEqual({ ok: true, head: person('王大'), others: [] })
  })

  it('requires the head name, names for filled-in members, and valid ganzhi', () => {
    expect(newHouseholdMembers([person(' ')])).toEqual({ ok: false, error: '請填第一位成員（戶長）的姓名' })
    expect(newHouseholdMembers([])).toEqual({ ok: false, error: '請填第一位成員（戶長）的姓名' })
    expect(newHouseholdMembers([person('王大'), person('', { phone: '0911' })])).toEqual({ ok: false, error: '第 2 位成員還沒填姓名' })
    expect(newHouseholdMembers([person('王大'), person('王二', { birthGanzhi: '甲丑' })]))
      .toEqual({ ok: false, error: '第 2 位成員（王二）的干支年不是六十甲子裡的組合' })
  })
})
