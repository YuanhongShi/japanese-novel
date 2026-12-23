import iconv from 'iconv-lite';
import * as cheerio from 'cheerio';
import { htmlToAozoraText, splitIntoChapters } from './fileParser.js';

/**
 * Curated catalog of iconic Japanese public-domain works on Aozora Bunko
 * with verified direct XHTML URLs so learners can browse and download reliably.
 */
export const AOZORA_CATALOG = [
  {
    id: 'aozora-92',
    title: '蜘蛛の糸',
    author: '芥川 龍之介',
    level: 'N3-N2',
    length: '短編',
    tags: ['名作', '仏教寓話', '入門おすすめ'],
    summary: '極楽の蓮池から地獄の底を見下ろしたお釈迦様が、悪人カンダタに一本の蜘蛛の糸を垂らす名作短編。',
    url: 'https://www.aozora.gr.jp/cards/000879/files/92_14545.html',
    accentColor: '#8B3A3A',
  },
  {
    id: 'aozora-127',
    title: '羅生門',
    author: '芥川 龍之介',
    level: 'N2',
    length: '短編',
    tags: ['古典題材', '心理描写', '教科書の定番'],
    summary: '平安時代の荒廃した羅生門で、生きるか死ぬかの狭間に立つ下人の心理を描いた芥川龍之介の代表作。',
    url: 'https://www.aozora.gr.jp/cards/000879/files/127_15260.html',
    accentColor: '#4A3B5C',
  },
  {
    id: 'aozora-1567',
    title: '走れメロス',
    author: '太宰 治',
    level: 'N2',
    length: '短編',
    tags: ['友情', '名作', 'テンポが良い'],
    summary: '暴君ディオニスに処刑を言い渡されたメロスが、親友セリヌンティウスを人質に妹の結婚式のため走り抜ける感動作。',
    url: 'https://www.aozora.gr.jp/cards/000035/files/1567_14913.html',
    accentColor: '#B85042',
  },
  {
    id: 'aozora-301',
    title: '人間失格',
    author: '太宰 治',
    level: 'N2-N1',
    length: '中編',
    tags: ['純文学', '内省', '超人気'],
    summary: '「恥の多い生涯を送って来ました」で始まる、大庭葉蔵の三つの手記を通して人間の弱さと孤独を描く不朽の名作。',
    url: 'https://www.aozora.gr.jp/cards/000035/files/301_14912.html',
    accentColor: '#2E4053',
  },
  {
    id: 'aozora-799',
    title: '夢十夜',
    author: '夏目 漱石',
    level: 'N2',
    length: '短編集',
    tags: ['幻想', '美しい日本語', '短編10話'],
    summary: '「こんな夢を見た。」で始まる十の不思議な夢の物語。幻想的で余韻の残る夏目漱石の傑作短編集。',
    url: 'https://www.aozora.gr.jp/cards/000148/files/799_14972.html',
    accentColor: '#2C5F4E',
  },
  {
    id: 'aozora-773',
    title: 'こころ',
    author: '夏目 漱石',
    level: 'N2-N1',
    length: '長編',
    tags: ['明治文学', '心理', '名作'],
    summary: '「私」と「先生」の交流、そして先生の遺書によって明かされる過去の罪と明治の精神を描く日本近代文学の金字塔。',
    url: 'https://www.aozora.gr.jp/cards/000148/files/773_14560.html',
    accentColor: '#5D4E37',
  },
  {
    id: 'aozora-752',
    title: '坊っちゃん',
    author: '夏目 漱石',
    level: 'N2',
    length: '中編',
    tags: ['ユーモア', '会話が多い', '痛快'],
    summary: '江戸っ子気質の正直な青年教師が四国の学校に赴任し、個性的な同僚や生徒たちと繰り広げる痛快な物語。',
    url: 'https://www.aozora.gr.jp/cards/000148/files/752_14964.html',
    accentColor: '#3B6978',
  },
  {
    id: 'aozora-43754',
    title: '注文の多い料理店',
    author: '宮沢 賢治',
    level: 'N3',
    length: '短編',
    tags: ['童話', 'ファンタジー', '入門おすすめ'],
    summary: '山奥で迷った二人の紳士が見つけた西洋料理店「山猫軒」。扉ごとに書かれた不思議な注文の正体とは？',
    url: 'https://www.aozora.gr.jp/cards/000081/files/43754_17659.html',
    accentColor: '#355E3B',
  },
  {
    id: 'aozora-456',
    title: '銀河鉄道の夜',
    author: '宮沢 賢治',
    level: 'N3-N2',
    length: '中編',
    tags: ['幻想', '星と旅', '感動作'],
    summary: '孤独な少年ジョバンニが親友カムパネルラと銀河鉄道に乗って夜空を旅する、切なくも美しい宮沢賢治の代表作。',
    url: 'https://www.aozora.gr.jp/cards/000081/files/456_15050.html',
    accentColor: '#1E3A5F',
  },
  {
    id: 'aozora-121',
    title: 'ごん狐',
    author: '新美 南吉',
    level: 'N4-N3',
    length: '短編',
    tags: ['童話', '初心者おすすめ', '感動'],
    summary: 'いたずら好きの子狐ごんと兵十の、すれ違いと優しさを描いた心温まる名作童話。初級〜中級学習者に最適。',
    url: 'https://www.aozora.gr.jp/cards/000121/files/628_14895.html',
    accentColor: '#C26D3A',
  },
  {
    id: 'aozora-624',
    title: '山月記',
    author: '中島 敦',
    level: 'N1',
    length: '短編',
    tags: ['漢文調', '芸術家', '名文'],
    summary: '詩人としての名声を求めすぎた李徴が、やがて虎へと姿を変えてしまう。自尊心と羞恥心を描いた圧倒的名作。',
    url: 'https://www.aozora.gr.jp/cards/000119/files/624_14544.html',
    accentColor: '#6D4C41',
  },
  {
    id: 'aozora-424',
    title: '檸檬',
    author: '梶井 基次郎',
    level: 'N2-N1',
    length: '短編',
    tags: ['感性', '京都', '美しい描写'],
    summary: '憂鬱な日々を送る「私」が果物屋で買った一個の檸檬を丸善の画集の上にそっと置いて立ち去る瑞々しい短編。',
    url: 'https://www.aozora.gr.jp/cards/000074/files/424_19826.html',
    accentColor: '#B59B2A',
  },
  {
    id: 'aozora-1779',
    title: '人間椅子',
    author: '江戸川 乱歩',
    level: 'N2',
    length: '短編',
    tags: ['ミステリー', '怪奇', '面白い'],
    summary: '女流作家のもとに届いた一通の告白の手紙。それは肘掛け椅子の中に潜み続けた男の異様な物語だった。',
    url: 'https://www.aozora.gr.jp/cards/001779/files/56648_58207.html',
    accentColor: '#5C2C35',
  },
  {
    id: 'aozora-129',
    title: '手袋を買いに',
    author: '新美 南吉',
    level: 'N4-N3',
    length: '短編',
    tags: ['童話', 'やさしい日本語', '冬'],
    summary: '雪の夜、お母さん狐に手を人間の手に変えてもらった子狐が、初めて町へ手袋を買いに出かける優しい物語。',
    url: 'https://www.aozora.gr.jp/cards/000121/files/637_13341.html',
    accentColor: '#4A6FA5',
  },
  {
    id: 'aozora-19',
    title: '桜の森の満開の下',
    author: '坂口 安吾',
    level: 'N2-N1',
    length: '短編',
    tags: ['幻想', '妖艶', '桜'],
    summary: '満開の桜の森に潜む言い知れぬ孤独と狂気。山賊と美しい女の奇妙な物語を描く坂口安吾の傑作。',
    url: 'https://www.aozora.gr.jp/cards/001095/files/42618_21410.html',
    accentColor: '#A6546D',
  },
  {
    id: 'aozora-178',
    title: '高瀬舟',
    author: '森 鴎外',
    level: 'N2',
    length: '短編',
    tags: ['歴史', '哲学', '知足'],
    summary: '弟殺しの罪で島流しになる喜助が、なぜこれほど穏やかな顔をしているのか。護送の同心・羽田庄兵衛が問いかける。',
    url: 'https://www.aozora.gr.jp/cards/000129/files/691_15352.html',
    accentColor: '#3D5A6C',
  },
];

export function searchAozoraCatalog(query = '') {
  const q = query.trim().toLowerCase();
  if (!q) return AOZORA_CATALOG;
  return AOZORA_CATALOG.filter(
    (item) =>
      item.title.toLowerCase().includes(q) ||
      item.author.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      item.level.toLowerCase().includes(q) ||
      item.tags.some((t) => t.toLowerCase().includes(q))
  );
}

/**
 * Fetch and parse an Aozora Bunko XHTML page into chapters with preserved ruby furigana.
 */
export async function fetchAozoraNovel(idOrUrl) {
  const catalogItem = AOZORA_CATALOG.find(
    (item) => item.id === idOrUrl || item.url === idOrUrl
  );
  const url = catalogItem ? catalogItem.url : idOrUrl;

  if (!url || !url.startsWith('https://www.aozora.gr.jp/')) {
    throw new Error('仅支持有效的青空文庫 URL');
  }

  const res = await fetch(url, {
    headers: { 'User-Agent': 'KotoYomi/1.0 (Japanese Learning Reader)' },
  });
  if (!res.ok) {
    throw new Error(`无法获取青空文庫页面 (HTTP ${res.status})`);
  }

  const arrayBuf = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  const contentType = res.headers.get('content-type') || '';

  let html;
  if (contentType.toLowerCase().includes('utf-8')) {
    html = buf.toString('utf8');
  } else {
    // Most Aozora Bunko XHTML files are Shift_JIS
    html = iconv.decode(buf, 'Shift_JIS');
    if (html.includes('charset=utf-8') || html.includes('charset="utf-8"')) {
      html = buf.toString('utf8');
    }
  }

  const $ = cheerio.load(html);
  const title =
    catalogItem?.title ||
    $('.title').first().text().trim() ||
    $('h1').first().text().trim() ||
    '青空文庫作品';
  const author =
    catalogItem?.author ||
    $('.author').first().text().trim() ||
    $('h2').first().text().trim() ||
    '著者不明';

  const mainHtml = $('.main_text').html() || $('body').html() || '';
  const aozoraText = htmlToAozoraText(mainHtml);
  const chapters = splitIntoChapters(aozoraText, '本文');

  return {
    title,
    author,
    source: 'aozora',
    sourceUrl: url,
    accentColor: catalogItem?.accentColor || '#8B3A3A',
    summary: catalogItem?.summary || '青空文庫より取得したパブリックドメイン作品。',
    chapters,
  };
}

/**
 * Search free web novels from 小説家になろう (Syosetsu / Narou) official public JSON API.
 */
export async function searchSyosetsu({ query = '', order = 'weekly', limit = 15 } = {}) {
  const params = new URLSearchParams({
    out: 'json',
    lim: String(Math.min(Math.max(Number(limit) || 15, 1), 25)),
    order: order || 'weekly',
    of: 't-n-w-s-k-ga-gl-g',
  });
  if (query && query.trim()) {
    params.set('word', query.trim());
  }

  const apiUrl = `https://api.syosetsu.com/novelapi/api/?${params.toString()}`;
  const res = await fetch(apiUrl, {
    headers: { 'User-Agent': 'KotoYomi/1.0 (Japanese Learning Reader)' },
  });
  if (!res.ok) {
    throw new Error(`小説家になろう API 请求失败 (HTTP ${res.status})`);
  }

  const json = await res.json();
  // First element in Narou API response is { allcount: N }
  const items = Array.isArray(json) ? json.slice(1) : [];

  return items.map((item) => ({
    ncode: (item.ncode || '').toLowerCase(),
    title: item.title || '無題',
    author: item.writer || '作者不明',
    summary: (item.story || '').replace(/\r\n/g, '\n').trim(),
    keywords: (item.keyword || '').split(/\s+/).filter(Boolean).slice(0, 5),
    episodeCount: Number(item.general_all_no || 0),
    length: Number(item.length || 0),
    url: `https://ncode.syosetsu.com/${(item.ncode || '').toLowerCase()}/`,
  }));
}

/**
 * Fetch chapter table of contents + initial chapters from a Syosetsu novel.
 */
export async function fetchSyosetsuNovel(ncodeRaw, maxChapters = 5) {
  const ncode = String(ncodeRaw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (!ncode) throw new Error('无效的 ncode');

  const indexUrl = `https://ncode.syosetsu.com/${ncode}/`;
  const res = await fetch(indexUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    },
  });
  if (!res.ok) {
    throw new Error(`无法加载小说主页 (HTTP ${res.status})`);
  }

  const html = await res.text();
  const $ = cheerio.load(html);

  const title =
    $('.p-novel__title, .novel_title').first().text().trim() || `なろう作品 (${ncode})`;
  const author =
    $('.p-novel__author a, .novel_writername a').first().text().trim() ||
    $('.p-novel__author, .novel_writername').first().text().replace(/作者[：:]/, '').trim() ||
    '作者不明';
  const summary = $('.p-novel__summary, #novel_ex').first().text().trim();

  // Check if it's a short one-shot story (短編) rendered right on the index page
  const oneshotBody = $('.p-novel__body, #novel_honbun').first();
  if (oneshotBody.length && oneshotBody.text().trim().length > 80) {
    const content = htmlToAozoraText(oneshotBody.html() || '');
    return {
      title,
      author,
      ncode,
      source: 'syosetsu',
      sourceUrl: indexUrl,
      summary,
      accentColor: '#3A5A78',
      chapters: [{ id: 'ch-1', title: '短編', content }],
    };
  }

  // Serialized novel: collect chapter links
  const episodeLinks = [];
  $('.p-eplist__subtitle, .subtitle a').each((_, el) => {
    const $el = $(el);
    const href = $el.attr('href');
    const epTitle = $el.text().trim();
    if (href && epTitle) {
      const fullUrl = href.startsWith('http')
        ? href
        : `https://ncode.syosetsu.com${href.startsWith('/') ? '' : '/'}${href}`;
      episodeLinks.push({ title: epTitle, url: fullUrl });
    }
  });

  const chaptersToFetch = episodeLinks.slice(0, Math.min(Number(maxChapters) || 5, 10));
  const chapters = [];

  for (let i = 0; i < chaptersToFetch.length; i++) {
    const ep = chaptersToFetch[i];
    try {
      const epRes = await fetch(ep.url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        },
      });
      if (!epRes.ok) continue;
      const epHtml = await epRes.text();
      const $ep = cheerio.load(epHtml);
      const bodyHtml = $ep('.p-novel__body, #novel_honbun').first().html() || '';
      const content = htmlToAozoraText(bodyHtml);
      if (content) {
        chapters.push({
          id: `ch-${i + 1}`,
          title: ep.title,
          content,
        });
      }
    } catch {
      // Skip transient episode fetch error
    }
  }

  if (chapters.length === 0) {
    throw new Error('未能从该作品解析出章节正文');
  }

  return {
    title,
    author,
    ncode,
    source: 'syosetsu',
    sourceUrl: indexUrl,
    summary,
    totalEpisodes: episodeLinks.length,
    accentColor: '#3A5A78',
    chapters,
  };
}

const KAKUYOMU_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

/**
 * Search or browse ranked free Japanese web novels on カクヨム (Kakuyomu).
 */
export async function searchKakuyomu({ query = '', genre = 'all', limit = 20 } = {}) {
  const safeGenres = new Set(['all', 'completed', 'sf', 'fantasy', 'love_story', 'mystery', 'drama', 'horror']);
  const chosenGenre = safeGenres.has(genre) ? genre : 'all';

  let url = '';
  if (chosenGenre === 'completed') {
    url =
      query && query.trim()
        ? `https://kakuyomu.jp/search?q=${encodeURIComponent(query.trim())}&serial_status=completed&order=weekly_ranking`
        : 'https://kakuyomu.jp/search?serial_status=completed&order=weekly_ranking';
  } else {
    url =
      query && query.trim()
        ? `https://kakuyomu.jp/search?q=${encodeURIComponent(query.trim())}`
        : `https://kakuyomu.jp/rankings/${chosenGenre}/weekly?work_variation=long`;
  }

  const res = await fetch(url, {
    headers: { 'User-Agent': KAKUYOMU_UA },
  });
  if (!res.ok) {
    throw new Error(`カクヨム 页面加载失败 (HTTP ${res.status})`);
  }

  const html = await res.text();
  const nextDataMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!nextDataMatch) {
    throw new Error('未能解析カクヨム作品列表');
  }

  const nextJson = JSON.parse(nextDataMatch[1]);
  const apollo = nextJson?.props?.pageProps?.__APOLLO_STATE__ || {};

  const works = Object.values(apollo).filter(
    (v) => v && typeof v === 'object' && v.__typename === 'Work' && v.id && v.title
  );

  const maxItems = Math.min(Math.max(Number(limit) || 20, 1), 30);
  const seen = new Set();
  const items = [];

  for (const w of works) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);

    const authorRef = w.author?.__ref;
    const authorObj = authorRef ? apollo[authorRef] : null;
    const author =
      authorObj?.activityName || authorObj?.name || 'カクヨム作者';

    items.push({
      ncode: String(w.id),
      title: String(w.title || '無題'),
      author: String(author),
      summary: String(w.introduction || w.catchphrase || '').trim(),
      keywords: Array.isArray(w.tagLabels) ? w.tagLabels.slice(0, 4) : [],
      episodeCount: Number(w.publicEpisodeCount || 0),
      length: Number(w.totalCharacterCount || 0),
      serialStatus: w.serialStatus === 'COMPLETED' ? 'completed' : 'ongoing',
      url: `https://kakuyomu.jp/works/${w.id}`,
    });

    if (items.length >= maxItems) break;
  }

  return items;
}

/**
 * Fetch chapters of a Kakuyomu free web novel, preserving native <ruby> furigana.
 */
export async function fetchKakuyomuNovel(workIdRaw, maxChapters = 5, startIndex = 0) {
  const workId = String(workIdRaw || '').replace(/[^0-9]/g, '');
  if (!workId) throw new Error('无效的カクヨム作品 ID');

  const workUrl = `https://kakuyomu.jp/works/${workId}`;
  const res = await fetch(workUrl, {
    headers: { 'User-Agent': KAKUYOMU_UA },
  });
  if (!res.ok) {
    throw new Error(`无法加载作品主页 (HTTP ${res.status})`);
  }

  const html = await res.text();
  const nextDataMatch = html.match(
    /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/
  );
  if (!nextDataMatch) {
    throw new Error('未能解析作品目录');
  }

  const nextJson = JSON.parse(nextDataMatch[1]);
  const apollo = nextJson?.props?.pageProps?.__APOLLO_STATE__ || {};
  const workObj = apollo[`Work:${workId}`] || Object.values(apollo).find((v) => v?.__typename === 'Work');

  const title = workObj?.title || `カクヨム作品 (${workId})`;
  const authorRef = workObj?.author?.__ref;
  const author = (authorRef && apollo[authorRef]?.activityName) || 'カクヨム作者';
  const summary = String(workObj?.introduction || workObj?.catchphrase || '').trim();

  // Extract ordered episode IDs from TableOfContentsChapter or Episode entries
  const episodeList = [];
  const tocRefs = workObj?.tableOfContents || [];
  for (const tocRef of tocRefs) {
    const tocNode = tocRef?.__ref ? apollo[tocRef.__ref] : null;
    if (!tocNode) continue;
    const epRefs = tocNode.episodeUnions || [];
    for (const epRef of epRefs) {
      const ep = epRef?.__ref ? apollo[epRef.__ref] : null;
      if (ep?.id) {
        episodeList.push({ id: String(ep.id), title: String(ep.title || '無題') });
      }
    }
  }

  // Fallback if tableOfContents structure differs
  if (episodeList.length === 0) {
    for (const val of Object.values(apollo)) {
      if (val && val.__typename === 'Episode' && val.id) {
        episodeList.push({ id: String(val.id), title: String(val.title || '無題') });
      }
    }
  }

  const safeStart = Math.max(0, Number(startIndex) || 0);
  const safeCount = Math.min(Math.max(Number(maxChapters) || 5, 1), 10);
  const toFetch = episodeList.slice(safeStart, safeStart + safeCount);
  const chapters = [];

  for (let i = 0; i < toFetch.length; i++) {
    const ep = toFetch[i];
    try {
      const epUrl = `https://kakuyomu.jp/works/${workId}/episodes/${ep.id}`;
      const epRes = await fetch(epUrl, {
        headers: { 'User-Agent': KAKUYOMU_UA },
      });
      if (!epRes.ok) continue;
      const epHtml = await epRes.text();
      const $ep = cheerio.load(epHtml);
      const bodyHtml = $ep('.widget-episodeBody').html() || '';
      const content = htmlToAozoraText(bodyHtml);
      if (content) {
        chapters.push({
          id: `ch-${safeStart + i + 1}`,
          title: ep.title,
          content,
        });
      }
    } catch {
      // Skip transient episode fetch error
    }
  }

  if (chapters.length === 0 && safeStart === 0) {
    throw new Error('未能提取到该作品的章节正文');
  }

  return {
    title,
    author,
    source: 'syosetsu',
    sourceUrl: workUrl,
    summary,
    totalEpisodes: episodeList.length,
    serialStatus: workObj?.serialStatus === 'COMPLETED' ? 'completed' : 'ongoing',
    accentColor: '#3A5A78',
    chapters,
  };
}
