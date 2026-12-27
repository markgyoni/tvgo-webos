import { expect, test } from 'vitest';
import { psshIn } from '../app/src/keys';
import { firstPieces, simple } from '../app/src/manifest';

const bytes = (...parts: (string | number[])[]) => new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? Array.from(p, (c) => c.charCodeAt(0)) : p)));
const widevine = 'edef8ba979d64acea3c827dcd51d21ed'.match(/../g)!.map((x) => parseInt(x, 16)), other = Array(16).fill(7) as number[];
const psshBox = (system: number[], data: number[]) => [0, 0, 0, 32 + data.length, ...bytes('pssh'), 0, 0, 0, 0, ...system, 0, 0, 0, data.length, ...data];

test('finds Widevine\'s data in a piece of media, whatever other systems it names', () => {
  const found = psshIn(bytes('....moov', psshBox(other, [9]), psshBox(widevine, [5, 6]), 'mdat'))!;
  expect(Array.from(atob(found), (c) => c.charCodeAt(0))).toEqual(psshBox(widevine, [5, 6]));
  expect(psshIn(bytes('....moov and more'))).toBeNull();
  expect(psshIn(bytes('....', psshBox(widevine, [5, 6]).slice(0, 30)))).toBeNull();
});

const protection = '<ContentProtection schemeIdUri="urn:uuid:EDEF" value="Widevine"/><ContentProtection schemeIdUri="x"><y>1</y></ContentProtection>';
const set = (kind: string, inside = '') => `<AdaptationSet contentType="${kind}">${inside}<SegmentTemplate media="x" initialization="Q($Bandwidth$)/F(${kind}=Init)&amp;a"><SegmentTimeline><S d="4"/></SegmentTimeline></SegmentTemplate><Representation id="a" bandwidth="400"/><Representation id="b" bandwidth="900"/></AdaptationSet>`;
const trick = set('trick', protection + '<EssentialProperty schemeIdUri="http://dashif.org/guidelines/trickmode"/>');

test('leaves only the plain tracks for Shaka', () => {
  expect(simple(`<MPD>${set('video', protection)}${trick}${set('audio', protection)}</MPD>`)).toBe(`<MPD>${set('video')}${set('audio')}</MPD>`);
});
test('calls subtitles what Shaka calls them', () => {
  expect(simple(`<MPD>${set('subtitle')}</MPD>`)).toContain('<AdaptationSet contentType="text">');
});
test('knows where each protected track says its key', () => {
  expect(firstPieces(`<MPD>${set('video', protection)}${trick}${set('audio')}</MPD>`, 'http://x/p/LIVE$1/Manifest?a=b')).toEqual(['http://x/p/LIVE$1/Q(400)/F(video=Init)&a']);
});
