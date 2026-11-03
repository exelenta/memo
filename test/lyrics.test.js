import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyLyric,lyrics} from '../public/lyrics.js';
test('Daily lyric changes at Korean midnight and is stable throughout a day',()=>{
 const a=dailyLyric(new Date('2026-11-03T14:59:59Z'));
 const b=dailyLyric(new Date('2026-11-03T15:00:00Z'));
 assert.equal(a.day,'2026-11-03');assert.equal(b.day,'2026-11-04');assert.notEqual(a.index,b.index);
 assert.equal(dailyLyric(new Date('2026-11-03T01:00:00Z')).index,a.index);
 assert.equal(lyrics.length,new Set(lyrics.map(x=>x.song)).size);
 for(const x of lyrics){assert.ok(x.line.split(/\s+/).length<=10);assert.ok(x.url.startsWith('https://'));}
});
