// Short, attributed excerpts. One excerpt per song; each stays under ten words.
export const lyrics = [
  {
    "line": "Slow down, you're doing fine.",
    "song": "Vienna",
    "artist": "Billy Joel",
    "url": "https://www.billyjoel.com/song/vienna-2/"
  },
  {
    "line": "You may say I'm a dreamer.",
    "song": "Imagine",
    "artist": "John Lennon",
    "url": "https://www.johnlennon.com/music/singles/imagine/"
  },
  {
    "line": "There is a crack in everything.",
    "song": "Anthem",
    "artist": "Leonard Cohen",
    "url": "https://music.bugs.co.kr/track/273512"
  },
  {
    "line": "Lights will guide you home.",
    "song": "Fix You",
    "artist": "Coldplay",
    "url": "https://www.shazam.com/song/1123076826/fix-you"
  },
  {
    "line": "We can be heroes, just for one day.",
    "song": "Heroes",
    "artist": "David Bowie",
    "url": "https://music.bugs.co.kr/track/1905869"
  },
  {
    "line": "The sun will rise and we will try again.",
    "song": "Truce",
    "artist": "twenty one pilots",
    "url": "https://music.apple.com/us/song/1614441625"
  },
  {
    "line": "Nothing's gonna change my world.",
    "song": "Across the Universe",
    "artist": "The Beatles",
    "url": "https://www.dmbeatles.com/song.php?song=7"
  },
  {
    "line": "May you stay forever young.",
    "song": "Forever Young",
    "artist": "Bob Dylan",
    "url": "https://www.bobdylan.com/songs/forever-young/"
  },
  {
    "line": "Time makes you bolder.",
    "song": "Landslide",
    "artist": "Fleetwood Mac",
    "url": "https://music.bugs.co.kr/track/80148562"
  },
  {
    "line": "If you fall, I will catch you.",
    "song": "Time After Time",
    "artist": "Cyndi Lauper",
    "url": "https://www.shazam.com/song/400603695/time-after-time/"
  },
  {
    "line": "Everything, everything will be just fine.",
    "song": "The Middle",
    "artist": "Jimmy Eat World",
    "url": "https://readdork.com/lyrics/jimmy-eat-world-the-middle-live-at-the930-club-2002"
  },
  {
    "line": "What a wonderful world.",
    "song": "What a Wonderful World",
    "artist": "Louis Armstrong",
    "url": "https://music.bugs.co.kr/track/352198"
  },
  {
    "line": "Don't let it get away.",
    "song": "Beautiful Day",
    "artist": "U2",
    "url": "https://www.u2.com/blogs/news/dont-let-it-get-away"
  },
  {
    "line": "Let it be.",
    "song": "Let It Be",
    "artist": "The Beatles",
    "url": "https://www.thebeatles.com/let-it-be"
  }
];
export function dailyLyric(now = new Date()) {
 const parts = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const part=type=>parts.find(p=>p.type===type).value;
 const day=part('year')+'-'+part('month')+'-'+part('day');
 const index=((Math.floor(Date.parse(day+'T00:00:00Z')/86400000)-Math.floor(Date.parse('2026-11-03T00:00:00Z')/86400000))%lyrics.length+lyrics.length)%lyrics.length;
 return {...lyrics[index],day,index};
}
