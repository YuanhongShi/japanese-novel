export interface BookstoreInfo {
  id: string;
  name: string;
  tagline: string;
  badge: string;
  url: string;
  tips: string;
  accent: string;
}

export const PAID_BOOKSTORES: BookstoreInfo[] = [
  {
    id: 'bookwalker',
    name: 'BOOK☆WALKER',
    tagline: '角川直营，轻小说、文库本、漫画最全',
    badge: '轻小说首选',
    url: 'https://bookwalker.jp/',
    tips: '支持海外信用卡支付，经常有新书返现与限时免费试读活动。',
    accent: '#2B6CB0',
  },
  {
    id: 'kindle-jp',
    name: 'Amazon Kindle (日本站)',
    tagline: '日文原版小说与 Kindle Unlimited 畅读库',
    badge: '藏书最广',
    url: 'https://www.amazon.co.jp/kindle-dbs/storefront',
    tips: '可配合 Kindle Unlimited 订阅畅读大量日文小说与轻小说。',
    accent: '#D97706',
  },
  {
    id: 'kobo-jp',
    name: '楽天 Kobo',
    tagline: '日文电子书大厂，支持标准 EPUB 生态',
    badge: 'EPUB 友好',
    url: 'https://books.rakuten.co.jp/e-book/',
    tips: '日本乐天电子书商店，经常有大额优惠券与积分返点。',
    accent: '#BF0000',
  },
  {
    id: 'booklive',
    name: 'BookLive!',
    tagline: '老牌日本综合电子书城，每日免费抽奖折扣券',
    badge: '折扣丰富',
    url: 'https://booklive.jp/',
    tips: '文库小说与大众文学分类清晰，提供大量免费试读样章。',
    accent: '#E05A2B',
  },
  {
    id: 'honto',
    name: 'honto 电子书',
    tagline: '丸善・淳久堂实体书店联合电子书平台',
    badge: '文学精选',
    url: 'https://honto.jp/ebook.html',
    tips: '纯文学、推理小说与日本书店大赏榜单推荐非常专业。',
    accent: '#1D6B87',
  },
  {
    id: 'booth',
    name: 'BOOTH (同人/独立小说)',
    tagline: '许多创作者提供无 DRM 的 PDF / EPUB 原版日语小说',
    badge: '可直接导入',
    url: 'https://booth.pm/ja/browse/%E5%B0%8F%E8%AA%AC%E3%83%BB%E3%83%A9%E3%82%A4%E3%83%88%E3%83%8E%E3%83%99%E3%83%AB',
    tips: '购买后下载的无 DRM PDF/EPUB 文件可直接点击本 App「导入」阅读并开启 AI 划词！',
    accent: '#B83B2A',
  },
];

export const FREE_WEB_SOURCES = [
  {
    id: 'syosetsu',
    name: '小説家になろう (成为小说家吧)',
    desc: '日本最大免费网络小说站，异世界、科幻、日常轻小说发源地（可复制章节导入本 App 阅读）',
    url: 'https://syosetu.com/',
  },
  {
    id: 'kakuyomu',
    name: 'カクヨム (Kakuyomu)',
    desc: '角川与 Hatena 运营的免费日语网络小说平台，现代轻小说质量极高',
    url: 'https://kakuyomu.jp/',
  },
  {
    id: 'nhk-easy',
    name: 'NHK NEWS WEB EASY',
    desc: '带完整振假名的每日简易日语新闻，非常适合 N4-N3 练手',
    url: 'https://www3.nhk.or.jp/news/easy/',
  },
  {
    id: 'tadoku',
    name: 'にほんごたどく (免费分级绘本/短篇)',
    desc: '从 Level 0 到 Level 5 的免费多读日语读物，附带 PDF 与朗读音频',
    url: 'https://tadoku.org/japanese/free-books/',
  },
];
