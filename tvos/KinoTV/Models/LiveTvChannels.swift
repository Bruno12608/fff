import Foundation

/// Official direct HLS (.m3u8) channels mirrored from Kino's web catalog.
/// All streams play natively in AVPlayer with zero web views, popups, or redirects.
enum LiveTvCatalog {
    static let channels: [LiveTvChannel] = [
        // VRT Live
        LiveTvChannel(
            id: "vrt-radio1",
            name: "VRT Radio 1 Live",
            group: "VRT Live",
            category: "News & Talk",
            tagline: "Official VRT live studio broadcast with Belgian news, interviews, and talk.",
            streamUrl: "https://live.vrtcdn.be/groupa/live/3c3a12b5-093d-4a19-ae1f-3e775433286e/live.isml/.m3u8",
            monogram: "1",
            toneHex: ["#102330", "#090C11"],
            featured: true
        ),
        LiveTvChannel(
            id: "vrt-stubru",
            name: "VRT StuBru Live",
            group: "VRT Live",
            category: "Music & Culture",
            tagline: "Studio Brussel live studio feed—alternative music, sessions, and shows.",
            streamUrl: "https://live.vrtcdn.be/groupb/live/450aa9d1-7173-47f3-aaaa-9701426f8ddd/live.isml/.m3u8",
            monogram: "SB",
            toneHex: ["#242414", "#0A0B0F"],
            featured: false
        ),
        LiveTvChannel(
            id: "vrt-radio2",
            name: "VRT Radio 2 Live",
            group: "VRT Live",
            category: "Entertainment",
            tagline: "Belgium's biggest live public station with music, stories, and regional updates.",
            streamUrl: "https://live.vrtcdn.be/groupa/live/66a9668e-b37b-4de2-878e-0218563b2dd2/live.isml/.m3u8",
            monogram: "2",
            toneHex: ["#2A1A14", "#0B0B10"],
            featured: false
        ),
        LiveTvChannel(
            id: "vrt-klara",
            name: "VRT Klara Live",
            group: "VRT Live",
            category: "Arts & Classical",
            tagline: "Live classical concerts, jazz, cinema soundtracks, and cultural programming.",
            streamUrl: "https://live.vrtcdn.be/groupb/live/9c429b62-e160-417a-b438-cdf985bcd352/live.isml/.m3u8",
            monogram: "K",
            toneHex: ["#1D1B28", "#090A10"],
            featured: false
        ),

        // Belgium TV
        LiveTvChannel(
            id: "kanaal-z",
            name: "Kanaal Z",
            group: "Belgium TV",
            category: "Business News",
            tagline: "Continuous Belgian financial, tech, and economic news in 1080p.",
            streamUrl: "https://d1hz1p2gea2zy4.cloudfront.net/live/rmgtv/RMG-TRENDSZNL-LIVE/index.m3u8",
            monogram: "Z",
            toneHex: ["#122030", "#090C11"],
            featured: true
        ),
        LiveTvChannel(
            id: "matele",
            name: "Matélé",
            group: "Belgium TV",
            category: "Regional TV",
            tagline: "Live Walloon television broadcasts in HD.",
            streamUrl: "https://live.matele.be/hls/live.m3u8",
            monogram: "MT",
            toneHex: ["#251D17", "#0A0B0F"],
            featured: false
        ),
        LiveTvChannel(
            id: "fun-vision",
            name: "Fun Vision",
            group: "Belgium TV",
            category: "Music TV",
            tagline: "Non-stop Belgian dance hits, live DJ mixes, and studio video.",
            streamUrl: "https://funradiovisionhd.vedge.infomaniak.com/livecast/ik:funradiovisionhd/manifest.m3u8",
            monogram: "FV",
            toneHex: ["#291522", "#0B0B10"],
            featured: false
        ),

        // DPG & Music
        LiveTvChannel(
            id: "qmusic-live",
            name: "Qmusic Live",
            group: "DPG & Music",
            category: "DPG Media · 720p",
            tagline: "Official live studio video stream from Qmusic.",
            streamUrl: "https://stream.qmusic.nl/qmusic/videohls.m3u8",
            monogram: "Q",
            toneHex: ["#2B1417", "#0B0B10"],
            featured: false
        ),
        LiveTvChannel(
            id: "radio-538",
            name: "Radio 538 Live",
            group: "DPG & Music",
            category: "Music & Shows",
            tagline: "Live studio feed from Radio 538 with non-stop hits and DJ shows.",
            streamUrl: "https://radio538.prd1.talpatvcdn.nl/22e9bbf9616547d7bc162c993009c533/index.m3u8",
            monogram: "538",
            toneHex: ["#12261E", "#080C0E"],
            featured: false
        ),
        LiveTvChannel(
            id: "dance-tv",
            name: "Dance Television",
            group: "DPG & Music",
            category: "Electronic · 1080p",
            tagline: "24/7 live electronic music, club sets, and festival visuals in 1080p.",
            streamUrl: "https://m1b2.worldcast.tv/dancetelevisionone/2/dancetelevisionone.m3u8",
            monogram: "DT",
            toneHex: ["#1B162C", "#090A10"],
            featured: false
        ),
        LiveTvChannel(
            id: "beattv",
            name: "BEATTV",
            group: "DPG & Music",
            category: "Entertainment · 1080p",
            tagline: "Live Dutch music videos, entertainment, and studio broadcasts in 1080p.",
            streamUrl: "https://tv.beatfm.nl/live.m3u8",
            monogram: "BT",
            toneHex: ["#251B14", "#0A0B0F"],
            featured: false
        ),
        LiveTvChannel(
            id: "360tunebox",
            name: "360TuneBox",
            group: "DPG & Music",
            category: "Music · 1080p",
            tagline: "Continuous international music television stream in HD.",
            streamUrl: "https://dash3.antik.sk/live/test_360_tunebox_medium_atk/playlist.m3u8",
            monogram: "360",
            toneHex: ["#261417", "#0A0B10"],
            featured: false
        ),

        // Netherlands TV
        LiveTvChannel(
            id: "at5",
            name: "AT5 Amsterdam",
            group: "Netherlands TV",
            category: "City News",
            tagline: "Live 1080p Amsterdam news, culture, and daily city coverage.",
            streamUrl: "https://takeoff.jetstre.am/?account=atvijf&file=live&output=playlist.m3u8&protocol=https&service=wowza&type=live",
            monogram: "AT5",
            toneHex: ["#281617", "#0B0B10"],
            featured: false
        ),
        LiveTvChannel(
            id: "1twente",
            name: "1Twente TV",
            group: "Netherlands TV",
            category: "Regional TV",
            tagline: "Live Dutch regional news and studio broadcasts in 1080p.",
            streamUrl: "https://ms7.mx-cd.net/dtv-11/198-989148/1Twente_TV.smil/chunklist_w954512639_b4292608_slNLD.m3u8",
            monogram: "1T",
            toneHex: ["#15232B", "#090B10"],
            featured: false
        ),
        LiveTvChannel(
            id: "1almere",
            name: "1AlmereTV",
            group: "Netherlands TV",
            category: "Regional TV",
            tagline: "Live Dutch public television broadcast stream.",
            streamUrl: "https://d3472rjicrodic.cloudfront.net/nlpo/clr-nlpo/709d5260/index.m3u8",
            monogram: "1A",
            toneHex: ["#13202E", "#090B10"],
            featured: false
        ),
        LiveTvChannel(
            id: "a1-tv",
            name: "A1 TV",
            group: "Netherlands TV",
            category: "Regional TV · 1080p",
            tagline: "Live Dutch local television news and events in 1080p.",
            streamUrl: "https://stream.a1mediagroep.nl/hls/a1tv.m3u8",
            monogram: "A1",
            toneHex: ["#18241F", "#090C10"],
            featured: false
        ),
        LiveTvChannel(
            id: "altena-tv",
            name: "Altena TV",
            group: "Netherlands TV",
            category: "Regional TV",
            tagline: "Live public regional television feed from the Netherlands.",
            streamUrl: "https://dnx1f4sl30ba2.cloudfront.net/nlpo/clr-nlpo/altenatv/index.m3u8",
            monogram: "AL",
            toneHex: ["#221E19", "#0B0B0F"],
            featured: false
        ),
        LiveTvChannel(
            id: "dtv-denbosch",
            name: "DTV Den Bosch",
            group: "Netherlands TV",
            category: "City TV · 1080p",
            tagline: "Live local news, talk, and community programming in 1080p.",
            streamUrl: "https://rrr.sz.xlcdn.com/?account=dtvmaasland&file=dtv2&output=playlist.m3u8&protocol=https&service=wowza&type=live",
            monogram: "DB",
            toneHex: ["#16202C", "#090B10"],
            featured: false
        ),
    ]

    static let groups: [String] = ["VRT Live", "Belgium TV", "DPG & Music", "Netherlands TV"]
}
