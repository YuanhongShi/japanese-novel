# 言読 KotoYomi — 后期功能更新与本机安装指南

本文档记录如何在后续为 **言読 KotoYomi** 新增/修改功能，并将更新后的版本安全覆盖安装到你的 iPhone（同时完整保留书架、阅读进度、生词本、读书笔记与 API 设置）。

---

## 标准迭代流程总览

```text
1. 修改功能代码  →  2. 本地预览与类型检查  →  3. 递增 buildNumber  →  4. 打包并覆盖安装到 iPhone
```

---

## 第一步：修改功能与本地快速调试

### 1. 常用代码目录速查

| 想要修改的内容 | 对应文件 |
| :--- | :--- |
| 我的书架、未读完/已读完分类、本地导入 | `src/screens/BookshelfScreen.tsx` |
| 发现页（青空文庫筛选、カクヨム分类、书城） | `src/screens/DiscoverScreen.tsx` |
| 青空文庫精选书库（增删书目、作家与类型） | `src/constants/aozoraCatalog.ts` |
| 内置默认 3 部名著 | `src/constants/starterBooks.ts` |
| 阅读器主控（进度记忆、听书、读完、追更） | `src/screens/ReaderScreen.tsx` |
| 阅读器排版、振假名、朱红划词、高亮与书签 | `src/components/ReaderCanvas.tsx` |
| 查词弹窗、AI 精讲、发音朗读 | `src/components/LookupModal.tsx` |
| 读书笔记弹窗（高亮批注 & 位置书签） | `src/components/NotesModal.tsx` |
| 生词本、SRS 闪卡复习、Anki 导出、笔记汇总 | `src/screens/VocabScreen.tsx` |
| 设置页（AI 大模型配置、默认排版、服务地址） | `src/screens/SettingsScreen.tsx` |
| 手机直连抓取（青空文庫 / カクヨム） | `src/services/directNovels.ts` |
| 查词、AI 接口与 API 路由 | `src/services/api.ts` |
| App 配色与 4 套纸张主题 | `src/constants/theme.ts` |
| App 名称、版本号、图标与 Bundle ID | `app.json` |

### 2. 启动本地预览（边改边看）

```bash
cd /Users/angelashi/Desktop/Projects/japanese-novel

# 仅启动前端（适合调试大部分手机直连功能，用手机 Expo Go 扫码）
npx expo start

# 如需同时调试 PDF 提取或本地 Kuromoji 服务
npm run dev

# 仅在电脑浏览器快速预览界面
npx expo start --web
```

### 3. 打包前必做：TypeScript 静态检查

每次改完代码准备打包前，先执行一次类型检查，确保 0 报错：

```bash
cd /Users/angelashi/Desktop/Projects/japanese-novel
npx tsc --noEmit
```

*(无输出且退出码为 0 即表示通过)*

---

## 第二步：更新版本号（不要改 Bundle ID）

打开 `app.json`，每次准备新打包安装到手机前，递增 `ios.buildNumber`：

```json
{
  "expo": {
    "version": "1.0.0",
    "ios": {
      "bundleIdentifier": "com.kotoyomi.japanesenovel",
      "buildNumber": "3"
    }
  }
}
```

- **小改动 / 新功能更新**：把 `buildNumber` 加 1（例如 `"2"` → `"3"` → `"4"`）。
- **大版本更新**（如 1.1.0、2.0.0）：同步更新 `version` 与 `buildNumber`。
- **重要**：**千万不要修改 `bundleIdentifier`**（保持 `com.kotoyomi.japanesenovel`）。iOS 依靠它识别这是同一个 App，直接覆盖安装才能保留原有数据。

> **小建议（Git 备份）**：每次验证通过后顺手提交一次 Git，方便随时回滚：
> ```bash
> git status
> git add .
> git commit -m "feat: 更新说明"
> ```

---

## 第三步：打包并覆盖安装到 iPhone

### 方式 A（推荐，当前使用）：Expo EAS 云打包直装

适合已有付费 Apple Developer 账号，无需连接数据线，云端打包后直接扫码覆盖安装。

#### 1. 检查登录状态（首次或换电脑时）
```bash
npx eas-cli whoami
# 如未登录则执行：
npx eas-cli login
```

#### 2. 触发云端 iOS 打包
```bash
cd /Users/angelashi/Desktop/Projects/japanese-novel
npx eas-cli build --platform ios --profile preview
```

- 构建过程约 5–10 分钟（可在终端或 Expo 网页控制台查看进度）。
- `.easignore` 已配置自动排除 `server/` 目录，减少上传体积。

#### 3. 手机扫码覆盖安装
1. 打包完成后，终端会输出一个安装二维码和链接。
2. 用 **iPhone 自带相机** 扫描二维码，在 Safari 中点击 **Install（安装）**。
3. **直接覆盖安装即可，不要先卸载旧版 App**。
4. 覆盖完成后打开 App，原有书架书籍、阅读进度、生词本、读书笔记、DeepSeek API Key 等都会完整保留。

---

### 方式 B（备选）：Mac + 数据线用 Xcode 本地直装

以下两种情况可以使用本机 Xcode 直接安装到手机（不消耗 EAS 云端次数）：
- 不想等云端队列，想通过数据线在 Mac 上直接编译安装；
- 未来如果 Apple Developer 年费不再续费，改用免费个人 Apple ID 签名续用。

#### 操作步骤
```bash
cd /Users/angelashi/Desktop/Projects/japanese-novel

# 1. 生成原生 iOS 工程目录（ios/）
npx expo prebuild --platform ios

# 2. 用 Xcode 打开工作区
open ios/KotoYomi.xcworkspace
```
*(若 `.xcworkspace` 名称与项目 slug 一致，直接 `open ios/*.xcworkspace`)*

在 Xcode 中：
1. 左侧选中项目根目录 → **Signing & Capabilities** → 选择你的 Apple ID / Team。
2. 用数据线连接 iPhone，在顶部设备下拉框选中你的 iPhone。
3. 点击左上角运行按钮 **▶（Run）**，等待编译完成即自动安装到手机。

> **签名有效期说明**：
> - **付费 Apple Developer 账号**（EAS `preview` 或 Xcode 签名）：每次打包有效期 **1 年**；在会员有效期内重新打包覆盖安装，即可续期 1 年。
> - **免费个人 Apple ID**（仅支持 Xcode 本地直装）：每次签名有效期 **7 天**；到期后 App 会暂时打不开，**切勿卸载**，连接 Mac 重新点一次 Xcode Run 覆盖签名即可恢复打开且数据不丢失。

---

## 第四步：常见问题与注意事项

### 1. 数据安全与备份提醒
- **切勿卸载旧版 App**：本 App 所有数据存在本机沙盒中，卸载会清空全部书架、笔记与生词。覆盖安装（同一 `bundleIdentifier`）则完全保留数据。
- 大版本更新前，可先在 App 内「学习 → 生词复习 → 导出 Anki」导出一份生词备份文件留存。

### 2. 更换新 iPhone 时如何添加设备
如果你换了新手机，需要先将新 iPhone 的 UDID 注册进 Apple Developer 的内部安装清单，再执行 `eas build`：

```bash
npx eas-cli device:create
```

按提示用新手机扫码注册设备，完成后再运行 `npx eas-cli build --platform ios --profile preview`。

### 3. 手机提示 `Developer Mode Required`
如果新手机或系统升级后首次打开提示需要开发者模式：
- 打开 iPhone **设置 → 隐私与安全性 → 开发者模式** → 开启并按提示重启手机即可。

### 4. 更换 App 图标时的避坑提醒
- iOS 应用图标文件路径为 `assets/ios-icon.png`（在 `app.json` 中配置）。
- **必须为 `1024 × 1024`、不带透明通道（No Alpha / 24-bit sRGB）的 PNG**，否则 iOS 系统可能会把图标渲染成纯黑色方块。
- 可用以下命令检查图标是否合格（确认输出包含 `hasAlpha: no` 且宽高均为 `1024`）：

```bash
sips -g pixelWidth -g pixelHeight -g hasAlpha assets/ios-icon.png
```
