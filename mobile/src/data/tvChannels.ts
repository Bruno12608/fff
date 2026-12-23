export interface MobileTvChannel {
  id: string;
  name: string;
  group: 'VRT Live' | 'DPG & Music' | 'Belgium TV' | 'Netherlands TV';
  category: string;
  streamUrl: string;
  monogram: string;
  tone: [string, string];
}

export interface MobileBroadcasterChannel {
  id: string;
  name: string;
  network: 'VTM GO' | 'VRT MAX' | 'Play';
  subtitle: string;
  url: string;
  monogram: string;
  tone: [string, string];
}

export const BROADCASTER_CHANNELS: MobileBroadcasterChannel[] = [
  { id: 'vtm-live', name: 'VTM Live', network: 'VTM GO', subtitle: 'VTM live & Nieuws', url: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm', monogram: 'VTM', tone: ['#241714', '#0B0C11'] },
  { id: 'vtm2-live', name: 'VTM 2 Live', network: 'VTM GO', subtitle: 'VTM 2 live', url: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm2', monogram: '2', tone: ['#28131A', '#0B0C11'] },
  { id: 'vtm3-live', name: 'VTM 3 Live', network: 'VTM GO', subtitle: 'Movies & series', url: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm3', monogram: '3', tone: ['#121C33', '#090B11'] },
  { id: 'vtm4-live', name: 'VTM 4 Live', network: 'VTM GO', subtitle: 'Action & entertainment', url: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm4', monogram: '4', tone: ['#201432', '#0A0B11'] },
  { id: 'vtm-gold-live', name: 'VTM Gold', network: 'VTM GO', subtitle: 'Classics live', url: 'https://www.vtmgo.be/vtmgo/live-kijken/vtm-gold', monogram: 'G', tone: ['#262013', '#0B0C10'] },
  { id: 'vrt-1', name: 'VRT 1 Live', network: 'VRT MAX', subtitle: 'VRT 1 & Journaal', url: 'https://www.vrt.be/vrtmax/kijk/', monogram: '1', tone: ['#14172B', '#090A10'] },
  { id: 'vrt-canvas', name: 'VRT Canvas', network: 'VRT MAX', subtitle: 'Current affairs', url: 'https://www.vrt.be/vrtmax/kijk/', monogram: 'C', tone: ['#102527', '#090C11'] },
  { id: 'vrt-sporza', name: 'Sporza Live', network: 'VRT MAX', subtitle: 'Live Belgian sports', url: 'https://www.vrt.be/vrtmax/kijk/', monogram: 'S', tone: ['#122419', '#090C10'] },
  { id: 'vrt-ketnet', name: 'Ketnet Live', network: 'VRT MAX', subtitle: 'Kids broadcast', url: 'https://www.vrt.be/vrtmax/kijk/', monogram: 'K', tone: ['#241C2B', '#0A0B11'] },
  { id: 'vrt-nws', name: 'VRT NWS', network: 'VRT MAX', subtitle: 'Latest Journaal', url: 'https://www.vrt.be/vrtmax/a-z/vrt-nws-journaal/', monogram: 'NWS', tone: ['#12222B', '#090C11'] },
  { id: 'play-live', name: 'Play Live', network: 'Play', subtitle: 'Play live TV', url: 'https://www.play.tv/live-kijken/play', monogram: 'P', tone: ['#2A141A', '#0A0B10'] },
  { id: 'play-fictie-live', name: 'Play Fictie', network: 'Play', subtitle: 'Drama & series', url: 'https://www.play.tv/live-kijken/play-fictie', monogram: 'PF', tone: ['#261621', '#0A0B11'] },
  { id: 'play-actie-live', name: 'Play Actie', network: 'Play', subtitle: 'Movies & action', url: 'https://www.play.tv/live-kijken/play-actie', monogram: 'PA', tone: ['#2B1618', '#0B0B10'] },
  { id: 'play-crime-live', name: 'Play Crime', network: 'Play', subtitle: 'Thrillers & detective', url: 'https://www.play.tv/live-kijken/play-crime', monogram: 'PC', tone: ['#191E2A', '#090B10'] },
  { id: 'play-nostalgie-live', name: 'Play Nostalgie', network: 'Play', subtitle: 'Music & radio TV', url: 'https://www.play.tv/live-kijken/play-nostalgie', monogram: 'PN', tone: ['#261B16', '#0B0B10'] },
  { id: 'play-kerst-live', name: 'Play Kerst', network: 'Play', subtitle: 'Holiday movies', url: 'https://www.play.tv/live-kijken/play-kerst', monogram: 'PK', tone: ['#14241F', '#080C0E'] },
];

export const LIVE_HLS_CHANNELS: MobileTvChannel[] = [
  { id: 'vrt-radio1', name: 'VRT Radio 1 Live', group: 'VRT Live', category: 'News & Talk', streamUrl: 'https://live.vrtcdn.be/groupa/live/3c3a12b5-093d-4a19-ae1f-3e775433286e/live.isml/.m3u8', monogram: 'R1', tone: ['#102330', '#090C11'] },
  { id: 'vrt-stubru', name: 'VRT StuBru Live', group: 'VRT Live', category: 'Music & Culture', streamUrl: 'https://live.vrtcdn.be/groupb/live/450aa9d1-7173-47f3-aaaa-9701426f8ddd/live.isml/.m3u8', monogram: 'SB', tone: ['#242414', '#0A0B0F'] },
  { id: 'vrt-radio2', name: 'VRT Radio 2 Live', group: 'VRT Live', category: 'Entertainment', streamUrl: 'https://live.vrtcdn.be/groupa/live/66a9668e-b37b-4de2-878e-0218563b2dd2/live.isml/.m3u8', monogram: 'R2', tone: ['#2A1A14', '#0B0B10'] },
  { id: 'vrt-klara', name: 'VRT Klara Live', group: 'VRT Live', category: 'Arts & Classical', streamUrl: 'https://live.vrtcdn.be/groupb/live/9c429b62-e160-417a-b438-cdf985bcd352/live.isml/.m3u8', monogram: 'KL', tone: ['#1D1B28', '#090A10'] },
  { id: 'kanaal-z', name: 'Kanaal Z', group: 'Belgium TV', category: 'Business News', streamUrl: 'https://d1hz1p2gea2zy4.cloudfront.net/live/rmgtv/RMG-TRENDSZNL-LIVE/index.m3u8', monogram: 'Z', tone: ['#122030', '#090C11'] },
  { id: 'matele', name: 'Matélé', group: 'Belgium TV', category: 'Regional TV', streamUrl: 'https://live.matele.be/hls/live.m3u8', monogram: 'MT', tone: ['#251D17', '#0A0B0F'] },
  { id: 'fun-vision', name: 'Fun Vision', group: 'Belgium TV', category: 'Music TV', streamUrl: 'https://funradiovisionhd.vedge.infomaniak.com/livecast/ik:funradiovisionhd/manifest.m3u8', monogram: 'FV', tone: ['#291522', '#0B0B10'] },
  { id: 'qmusic-live', name: 'Qmusic Live', group: 'DPG & Music', category: 'DPG Media · 720p', streamUrl: 'https://stream.qmusic.nl/qmusic/videohls.m3u8', monogram: 'Q', tone: ['#2B1417', '#0B0B10'] },
  { id: 'radio-538', name: 'Radio 538 Live', group: 'DPG & Music', category: 'Music & Shows', streamUrl: 'https://radio538.prd1.talpatvcdn.nl/22e9bbf9616547d7bc162c993009c533/index.m3u8', monogram: '538', tone: ['#12261E', '#080C0E'] },
  { id: 'dance-tv', name: 'Dance Television', group: 'DPG & Music', category: 'Electronic · 1080p', streamUrl: 'https://m1b2.worldcast.tv/dancetelevisionone/2/dancetelevisionone.m3u8', monogram: 'DT', tone: ['#1B162C', '#090A10'] },
  { id: 'beattv', name: 'BEATTV', group: 'DPG & Music', category: 'Entertainment · 1080p', streamUrl: 'https://tv.beatfm.nl/live.m3u8', monogram: 'BT', tone: ['#251B14', '#0A0B0F'] },
  { id: '360tunebox', name: '360TuneBox', group: 'DPG & Music', category: 'Music · 1080p', streamUrl: 'https://dash3.antik.sk/live/test_360_tunebox_medium_atk/playlist.m3u8', monogram: '360', tone: ['#261417', '#0A0B10'] },
  { id: 'at5', name: 'AT5 Amsterdam', group: 'Netherlands TV', category: 'City News', streamUrl: 'https://takeoff.jetstre.am/?account=atvijf&file=live&output=playlist.m3u8&protocol=https&service=wowza&type=live', monogram: 'AT5', tone: ['#281617', '#0B0B10'] },
  { id: '1twente', name: '1Twente TV', group: 'Netherlands TV', category: 'Regional TV', streamUrl: 'https://ms7.mx-cd.net/dtv-11/198-989148/1Twente_TV.smil/chunklist_w954512639_b4292608_slNLD.m3u8', monogram: '1T', tone: ['#15232B', '#090B10'] },
  { id: '1almere', name: '1AlmereTV', group: 'Netherlands TV', category: 'Regional TV', streamUrl: 'https://d3472rjicrodic.cloudfront.net/nlpo/clr-nlpo/709d5260/index.m3u8', monogram: '1A', tone: ['#13202E', '#090B10'] },
  { id: 'a1-tv', name: 'A1 TV', group: 'Netherlands TV', category: 'Regional TV · 1080p', streamUrl: 'https://stream.a1mediagroep.nl/hls/a1tv.m3u8', monogram: 'A1', tone: ['#18241F', '#090C10'] },
  { id: 'altena-tv', name: 'Altena TV', group: 'Netherlands TV', category: 'Regional TV', streamUrl: 'https://dnx1f4sl30ba2.cloudfront.net/nlpo/clr-nlpo/altenatv/index.m3u8', monogram: 'AL', tone: ['#221E19', '#0B0B0F'] },
  { id: 'dtv-denbosch', name: 'DTV Den Bosch', group: 'Netherlands TV', category: 'City TV · 1080p', streamUrl: 'https://rrr.sz.xlcdn.com/?account=dtvmaasland&file=dtv2&output=playlist.m3u8&protocol=https&service=wowza&type=live', monogram: 'DB', tone: ['#16202C', '#090B10'] },
];

export const ON_DEMAND_APPS = [
  { id: 'vrt-max', name: 'VRT MAX', tagline: 'VRT 1, Canvas, Ketnet, Sporza & archive', url: 'https://www.vrt.be/vrtmax/', color: '#38BDF8', monogram: 'VRT' },
  { id: 'vtm-go', name: 'VTM GO', tagline: 'All VTM channels, boxsets & films', url: 'https://www.vtmgo.be/', color: '#FB7185', monogram: 'VTM' },
  { id: 'play', name: 'Play', tagline: 'Play4–7 shows, films & replays', url: 'https://www.play.tv/', color: '#C084FC', monogram: 'PL' },
];
