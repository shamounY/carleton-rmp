import { describe, expect, it } from 'vitest';
import {
    getMySchedule, getRegisteredSchedule, getWorksheetSchedule, mergeSchedules, setRegisteredSchedule, setWorksheetSchedule,
} from '../src/shared/storage';
import { Section } from '../src/shared/types';

const meeting = (startDate: string | null) => ({
    days: ['M' as const], start: 600, end: 680, building: '', room: '', startDate, endDate: null, online: false,
});
const sec = (crn: string, startDate: string | null = null, title = 't'): Section => ({
    crn, subject: 'COMP', number: '1000', section: 'A', title, credits: 0.5, scheduleType: '', status: '', instructor: '',
    meetings: [meeting(startDate)], requirements: [],
});

describe('schedule storage', () => {
    it('registered replace drops a removed CRN', async () => {
        await setRegisteredSchedule('T1', [sec('40001'), sec('40002')]);
        await setRegisteredSchedule('T1', [sec('40002')]);
        expect((await getRegisteredSchedule('T1')).map((s) => s.crn)).toEqual(['40002']);
    });
    it('worksheet replace drops a removed CRN', async () => {
        await setWorksheetSchedule('T2', [sec('40001'), sec('40002')]);
        await setWorksheetSchedule('T2', [sec('40001')]);
        expect((await getWorksheetSchedule('T2')).map((s) => s.crn)).toEqual(['40001']);
    });
    it('getMySchedule is the union and registered wins ties', async () => {
        await setWorksheetSchedule('T3', [sec('1', null, 'worksheet'), sec('2')]);
        await setRegisteredSchedule('T3', [sec('1', null, 'registered'), sec('3')]);
        const mine = await getMySchedule('T3');
        expect(mine.map((s) => s.crn).sort()).toEqual(['1', '2', '3']);
        expect(mine.find((s) => s.crn === '1')?.title).toBe('registered');
    });
    it('mergeSchedules keeps the dated entry', () => {
        const merged = mergeSchedules([sec('1', '2026-09-08', 'dated')], [sec('1', null, 'undated')]);
        expect(merged).toHaveLength(1);
        expect(merged[0].title).toBe('dated');
    });
});
