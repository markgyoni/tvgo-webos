// Made-up channels and programmes for the README's pictures: node dist/test/fake.cjs --demo. None of them exists.
import { HOUR, iso } from '../src/util';

interface Show { title: string; minutes: number; plot: string; /** Has numbered episodes. */ series: boolean; rating: string }
interface Demo { name: string; genre: string; colour: string; look: 'plate' | 'words' | 'dot'; radio: boolean; shows: Show[] }

// Channel | category | colour | look, and below it: title | minutes | age | what it is about. A star marks a series.
const TEXT = `
Aurora One|Entertainment|#e4572e|plate
*The Lighthouse Keepers|50|12+|A storm cuts the island off, and the light goes out for the first time in ninety years. Mara has until midnight to find out who climbed the tower.
The Big Question|55|6+|Two families, twelve questions and one very loud buzzer. Tonight the losing team has to cook dinner for the winners.
*Harbour Street|45|12+|Nora finds the letter that her brother never sent. The café gets an unexpected offer.
Tonight with Vera Lane|40|12+|Vera talks to a glass blower, a polar guide and the man who has watched every sunrise for ten years.
Saturday on Ice|80|6+|Eight pairs, one rink. The final figures decide who comes back next week.
Aurora Two|Entertainment|#3d7ea6|plate
*Second Hand|30|6+|Leo buys a piano for nothing and soon learns why.
*The Night Porter's Guide|45|12+|A guest checks in under the name of someone who left thirty years ago.
Swap the House|60|6+|A narrow boat for a mountain hut: two couples change places for a week.
*Small Claims|25|12+|A garden gnome, two neighbours and a judge who has seen it all.
Beacon News|News|#c1121f|plate
News Hour|60|0+|The day's events at home and abroad, with reports from our correspondents.
The Briefing|30|0+|Three stories, explained in half an hour.
Markets Today|30|0+|What moved, and why.
World in Focus|45|0+|How a small port became the busiest in the north.
Lantern|Films|#f2a541|words
Caminandes: Llamigos|60|0+|Koro the llama has found the last red berries of the winter. So has Oti the penguin.
The Clockmaker's Daughter|115|12+|Vienna, 1911. A clock that nobody ordered arrives in the workshop, and it runs backwards.
Nine Miles to Morning|105|16+|A lorry driver picks up a hitchhiker who knows his name.
Corner Kick|Sport|#2a9d5b|plate
Live football: Northgate v Riverside|130|0+|The evening match under the lights. Riverside have not won here since 2009, but Northgate are without their captain.
Match Point|50|0+|The best rallies of the week.
The Long Run|45|0+|Forty-two kilometres through the desert, with those who came last.
Wildwood|Documentaries|#6a994e|words
*Life Under Snow|50|0+|Beneath a metre of snow it is never colder than zero. A winter with the smallest hunters of the forest.
*The River's Year|50|0+|Spring floods bring the pike into the meadows.
Wings over the Marsh|60|0+|Half a million cranes, and the village that feeds them.
Orbit|Documentaries|#5e60ce|dot
*Sky Without Borders|55|0+|From 400 kilometres up, the southern lights look like a green sea. The crew of the space station films them for a year.
*How Far Is Far|45|0+|Measuring the distance to a star with nothing but a pencil and two photographs.
The Last Rover|60|0+|Its mission was ninety days. It drove for fifteen years.
Pocket|Kids|#ff70a6|dot
*Captain Button|15|0+|The captain loses his hat to a very polite seagull.
*Mimi and the Moon|15|0+|Tonight the moon has a cold.
*The Tiny Builders|20|0+|A bridge made of biscuits, and rain on the way.
Saffron|Lifestyle|#e09f3e|words
*Five Things in a Pan|30|0+|Leeks, butter, beans, lemon and yesterday's bread.
*The Market Table|45|0+|Oysters at dawn and a cheese that has to be carried down the mountain.
Bake It Again|60|0+|The same cake, eleven times.
Vinyl|Music|#9d4edd|dot
Live at the Boathouse|75|0+|The Paper Lanterns play their first album from beginning to end.
Side B|45|0+|The songs that were never singles.
Late Strings|60|0+|A quartet, a church and four microphones.
Chronicle|Documentaries|#bc8a5f|words
*Maps That Lied|50|6+|The island that was on every chart for two hundred years, and was never there.
*Letters from the Attic|45|6+|A suitcase of postcards leads to a forgotten ballooning club.
Bridges|55|0+|Seven kilometres of steel, built twice.
Meridian|Lifestyle|#2ec4b6|dot
*Slow Trains|50|0+|Fourteen hours along the fjords, with one change.
*A Room with a View|30|0+|A lighthouse, a tree house and a hotel with a single guest.
Streets at Night|45|0+|Tokyo from space and from a noodle bar.
Slipstream|Sport|#ef233c|words
Hill Climb Classics|60|0+|Twelve bends, no guard rails.
*Pit Wall|40|0+|Two seconds decide a season.
Winter Rally: Day Two|90|0+|Fresh snow on the longest stage.
Velvet|Films|#d6336c|dot
The Understudy|100|12+|She knows every line of the play, and one that is not in it.
Letters to Lisbon|110|12+|Two strangers share a post-office box.
*Room 12|50|16+|The lift stops at a floor that is not on the plans.
Reel Classics|Films|#adb5bd|words
The Man from Platform Six|95|6+|A suitcase is swapped on the night train. From 1948.
Moonlight over Brighton|85|0+|A band without a singer meets a singer without a band. From 1937.
Headline 24|News|#1d6fb8|plate
Headlines|30|0+|The news every half hour.
Press Review|30|0+|What tomorrow's papers say.
Paper Moon|Kids|#ffb703|words
*Otter Space|20|0+|Someone has eaten the instructions.
*The Dragon Next Door|25|0+|He only wants to borrow some sugar.
Workshop|Lifestyle|#8d99ae|plate
*Fix It or Lose It|45|0+|A 1962 radio that only picks up one station.
*The Shed|30|0+|A canoe from a single tree.
Encore|Music|#c77dff|words
The Winter Concert|120|0+|Four choirs and an organ with five thousand pipes.
Backstage|30|0+|Ten minutes to curtain, and no second violin.
Radio Lighthouse|Radio|#f4a261|dot
Music for the Road|180|0+|
Radio Nocturne|Radio|#7b8cde|dot
Quiet Hours|240|0+|`;

const CHANNELS: Demo[] = [];
TEXT.trim().split('\n').forEach((line) => {
  const f = line.split('|');
  if (f[2]!.charAt(0) === '#') CHANNELS.push({ name: f[0]!, genre: f[1]!, colour: f[2]!, look: f[3] as Demo['look'], radio: f[1] === 'Radio', shows: [] });
  else CHANNELS[CHANNELS.length - 1]!.shows.push({ title: f[0]!.replace('*', ''), series: f[0]!.charAt(0) === '*', minutes: Number(f[1]), rating: f[2]!, plot: f[3]! });
});
const FAVOURITES = [5, 4, 7, 1, 6, 9, 3, 12];
const MINUTE = 60000, opened = Date.now();

interface Slot { n: number; k: number; start: number; end: number; round: number; show: Show }
/** The programmes of a channel, over and over again. What is on when the app opens is the first one, partly over. */
function slots(n: number, from: number, to: number): Slot[] {
  const { shows } = CHANNELS[n - 1]!, whole = shows.reduce((s, x) => s + x.minutes, 0) * MINUTE, zero = Math.floor((opened - shows[0]!.minutes * MINUTE * (0.2 + (n * 0.37) % 0.6)) / (5 * MINUTE)) * 5 * MINUTE, out: Slot[] = [];
  for (let round = Math.floor((from - zero) / whole), at = zero + round * whole; at < to; round++) {
    shows.forEach((show, k) => { const end = at + show.minutes * MINUTE; if (end > from && at < to) out.push({ n, k, start: at, end, round: round + 1000, show }); at = end; });
  }
  return out;
}
const programme = (s: Slot) => ({
  slot_type: 'schedule', program_id: `p${s.n}-${s.start}`, series_id: s.show.series ? `${s.n}-${s.k}` : null, start_time: iso(s.start), end_time: iso(s.end),
  description: s.show.title, episode_name: null, season_number: s.show.series ? 1 + s.n % 4 : null, episode_number: s.show.series ? 1 + s.round % 12 : null,
  genres: [{ name: CHANNELS[s.n - 1]!.genre }], ratings: s.show.rating, full_description: s.show.plot, content_flags: ['ct'],
});
const airing = (s: Slot) => ({ program_id: `p${s.n}-${s.start}`, name: s.show.title, station_id: 1000 + s.n, start_utc: iso(s.start), end_utc: iso(s.end), content_flags: ['ct'], ratings: s.show.rating });

export const demoFavourites = FAVOURITES;
export const demoDevices = [{ id: 'device-1', name: 'Living room TV', device_type: 'web' }, { id: 'phone', name: 'Phone', device_type: 'android' }, { id: 'tablet', name: 'Tablet', device_type: 'android' }];
/** Programmes that somebody has not finished: channel, which one before now, and how much of it was seen. */
export function demoBookmarks(): Record<string, unknown>[] {
  return [[4, 1, .62], [1, 2, .35], [11, 1, .8], [7, 3, .5], [12, 2, .2]].map(([n, back, seen]) => {
    const s = slots(n!, opened - 24 * HOUR, opened).filter((x) => x.end < opened).slice(-back!)[0]!, runtime = s.show.minutes * 60;
    return { id: [1000 + n!, iso(s.start), iso(s.end)].join('_'), bookmark_type: 'Catchup', title: s.show.title, program_id: `p${n}-${s.start}`, time_seconds: Math.round(runtime * seen!), runtime_seconds: runtime };
  });
}
/** The stand-in's answers that are different here; undefined for the rest. */
export function demo(path: string, q: URLSearchParams, url: string): unknown {
  if (path === '/bff/epg/channel/subscriptions') {
    const serviceCollection_service_map: Record<string, unknown> = {}, services_map: Record<string, unknown> = {};
    const channels = CHANNELS.map((c, i) => {
      const n = i + 1;
      serviceCollection_service_map[n] = { service_ids: ['s' + n] };
      services_map['s' + n] = { media_id: 'm' + n };
      return { service_collection_id: n, title: c.name, channel_number: n, is_audio: c.radio, station_id: 1000 + n, is_catchup_enabled: !c.radio, genres: c.radio ? [] : [{ name: c.genre, localised_name: c.genre }], channel_logo: `${url}/logo/${n}.svg` };
    });
    return { channels, serviceCollection_service_map, services_map };
  }
  if (path === '/bff/epg/channel/schedules') {
    const from = Date.parse(`${q.get('date')}T00:00:00Z`) + Number(q.get('hour_offset')) * HOUR, channels: Record<string, unknown> = {};
    CHANNELS.forEach((_, i) => { channels[1001 + i] = slots(i + 1, from, from + 3 * HOUR).map(programme); });
    return { channels };
  }
  if (path === '/bff/search/items/v2') {
    const text = (q.get('text_search') || '').toLowerCase(), found: unknown[] = [];
    CHANNELS.forEach((c, i) => c.shows.forEach((s, k) => { if (s.title.toLowerCase().indexOf(text) >= 0) found.push({ id: `${i + 1}-${k}`, name: s.title, entity_type: 'Series', station_ids: [String(1001 + i)] }); }));
    return q.get('item_type') === 'TVShow' ? { movies: [], tv_shows: found } : { movies: [], tv_shows: [] };
  }
  const series = path.match(/^\/bff\/details\/series\/(\d+)-(\d+)\/actions\/v2$/);
  if (series) {
    const all = slots(Number(series[1]), opened - 12 * HOUR, opened + 12 * HOUR).filter((s) => s.k === Number(series[2]));
    return { actions: { catchup_schedules: all.filter((s) => s.end <= opened).map(airing), schedules: all.filter((s) => s.end > opened).map(airing) } };
  }
  return undefined;
}
export function demoLogo(n: number): string {
  const c = CHANNELS[n - 1]!, words = c.name.split(' '), lines = c.name.length > 7 && words.length > 1 ? [words.slice(0, -1).join(' '), words[words.length - 1]!] : [c.name];
  const longest = Math.max.apply(null, lines.map((l) => l.length)), size = Math.min(lines.length > 1 ? 44 : 60, (c.look === 'dot' ? 210 : 320) / longest), start = 60 + size * .35 - (lines.length - 1) * size * .5;
  const ink = c.look === 'plate' ? '#fff' : c.colour, left = c.look === 'dot' ? 112 : 100;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120" viewBox="0 0 200 120">${c.look === 'plate' ? `<rect width="200" height="120" rx="14" fill="${c.colour}"/>` : ''}` +
    (c.look === 'dot' ? `<circle cx="22" cy="60" r="20" fill="${c.colour}"/><circle cx="30" cy="54" r="14" fill="#26242d"/>` : '') +
    lines.map((l, i) => `<text x="${left}" y="${start + i * size}" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-weight="800" font-size="${size}" fill="${c.look === 'dot' ? '#fff' : ink}"${c.look === 'words' ? ' font-style="italic"' : ''}>${l}</text>`).join('') + '</svg>';
}
/** The test stream is a minute long; a recording shows it over and over. It says it has the size of real channels. */
export function demoLong(mpd: string, minutes: number): string {
  const period = mpd.match(/<Period[\s\S]*<\/Period>/)![0]!;
  let all = '';
  for (let i = 0; i < minutes; i++) all += period.replace(/<Period[^>]*>/, `<Period id="${i}" start="PT${i * 60}S" duration="PT60S">`);
  return mpd.replace(period, () => all.replace(/ width="\d+" height="\d+"/g, ' width="1920" height="1080"')).replace(/mediaPresentationDuration="[^"]*"/, `mediaPresentationDuration="PT${minutes * 60}S"`);
}
