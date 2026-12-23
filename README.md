<div align="center">

<img src="docs/screenshots/home.jpg" width="260" alt="首页" />

# 病程随访助手 · Pain Vision

**让病人把病情说准、记全、按时吃药复诊的家庭就医助手（原型）**

以"一次发病 / 一次手术"为单位，从第一次不舒服一直记到痊愈，复诊时一分钟讲清楚。

[为什么做这个](#为什么做这个) · [核心功能](#核心功能) · [截图](#界面展示) · [不足与反思](#不足与反思) · [技术架构](#技术架构) · [本地运行](#本地运行)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![three.js](https://img.shields.io/badge/three.js-0.187-000000?logo=threedotjs&logoColor=white)
![Claude](https://img.shields.io/badge/LLM-Claude-D97757?logo=anthropic&logoColor=white)
![IndexedDB](https://img.shields.io/badge/存储-IndexedDB-F5A623)

</div>

---

## 为什么做这个

**初衷**：看病时最难的一步，往往不是检查，而是"把病情说清楚"。病人记不清哪天开始、疼在哪、怎么疼、吃过什么药；医生门诊只有几分钟，要从零散的描述里拼出病程。这个项目想解决三件事：

1. **让病人提供足够精准的信息，降低医生获取信息的难度**：对话式问诊一次只问一个关键问题，3D 人体标出部位和疼法，最后整理成医生一分钟能读完的客观摘要。
2. **记录每一次病情变化**：不是只记"今天疼不疼"，而是把一次病程从开始到结束串成可回看的时间线，分阶段、带照片、能补记。
3. **提醒**：用药提醒（按顿打卡）和看诊提醒（复诊日期进日历）。

**洞察**：

- 病情是"过程"而不是"某一刻的状态"。同一个症状，医生更想知道它是在变好还是变坏、用药后有没有变化，所以核心数据结构是**病程**，而不是单条记录。
- 不同病程要记的东西不一样：疼痛看强度和疼法，术后伤口看的是**宽不宽、有没有拉扯感**。记录方式要跟着病程走。
- 一次病程天然有阶段（术前 → 手术 → 拆线 → 防疤），按阶段总结比按月份更贴近医生的思路。
- 患者自报的信息要和诊断分开：摘要只陈述事实，不下诊断；诊断原文里的"？""待排"原样保留。

> 示例数据里的"舟"是作者本人皮脂腺痣切除术后的真实病程（文字按本人口述整理）。仓库里的照片是 AI 生成的示意图，真实照片只保留在本机、不进仓库。

## 核心功能

| | 功能 | 说明 |
|---|---|---|
| 🗣️ | **说清楚** | 对话式问诊，一次只追问一个关键问题，主动排查危险信号；在 3D 人体上标出部位和疼法（81 个分区，点状 / 片状 / 线状 / 放射） |
| 📝 | **记下来** | 每天记疼痛或伤口变化（宽不宽、拉扯感），可加照片、自定义标签，可以补记过去任意一天 |
| 📈 | **看过程** | 病程分阶段，时间线最近的在上面，配疼痛 / 伤口趋势图，一眼看出在好转还是在变差 |
| 💊 | **管用药** | 拍处方自动识别；同一时刻的药合成一顿，一键"都吃了"；每种药注明是哪次就诊、哪位医生开的 |
| 📅 | **日历提醒** | 一张月历看全家人每天有没有按时吃药、疼不疼、伤口怎么样、哪天约了医生（约好的复诊加粗加框） |
| 🩺 | **给医生看** | 大模型生成客观摘要 + 分阶段小结 + 首次与最近对比 + 原话和照片，可打印 |
| 🛍️ | **找好物** | 按正在经历的病程推荐护理用品和科普（演示用的商业化入口，未接入商城） |

## 界面展示

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/new.jpg" width="240" /><br /><b>对话式新建病程</b></td>
    <td align="center"><img src="docs/screenshots/episode-pain.jpg" width="240" /><br /><b>3D 人体标出部位与疼法</b></td>
    <td align="center"><img src="docs/screenshots/episode-wound.jpg" width="240" /><br /><b>术后伤口：分阶段 + 伤口近况</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/timeline.jpg" width="240" /><br /><b>时间线（最近的在上面）</b></td>
    <td align="center"><img src="docs/screenshots/entry.jpg" width="240" /><br /><b>记一条：宽不宽、拉扯感、标签</b></td>
    <td align="center"><img src="docs/screenshots/today.jpg" width="240" /><br /><b>今日：按顿吃药，一键都吃了</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/calendar.jpg" width="240" /><br /><b>日历：服药 / 症状 / 复诊</b></td>
    <td align="center"><img src="docs/screenshots/meds.jpg" width="240" /><br /><b>用药：注明哪位医生开的</b></td>
    <td align="center"><img src="docs/screenshots/doctor.jpg" width="240" /><br /><b>给医生看：分阶段小结</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/shop.jpg" width="240" /><br /><b>好物：护理用品与科普</b></td>
    <td colspan="2" align="center"><img src="docs/screenshots/desktop.jpg" width="480" /><br /><b>电脑打开显示居中的手机外框</b></td>
  </tr>
</table>

## 不足与反思

- **"说清楚"和"给医生看"打不过大厂。** 对话式问诊、整理摘要这两块，和蚂蚁阿福这类产品比没有优势：它们有更全的医疗知识、医院和医生的连接、更大的用户量。这个原型在这里能做的，更多是验证"按病程组织信息"这种形态。
- **记录习惯怎么养成，还没有答案。** 记录的价值要靠持续记录才能体现，但大多数人好一点就不记了。目前只做了降低单次记录成本（一键"今天没疼""伤口挺好"、补记、标签），还没有解决"为什么要坚持记"这个动机问题。
- **提醒只是页面内的。** 没有系统推送，用户不打开 App 就收不到提醒。
- **没有账号和云端。** 数据只在本机浏览器里，换设备、清缓存就没了；家人之间也不能共享。

## 怎么做到的

```mermaid
flowchart LR
  A[对话式讲述] -->|大模型追问 / 本地规则兜底| B[病程<br/>标题·开始日期·部位·疼法]
  B --> C[每日记录<br/>疼痛 或 伤口宽窄/拉扯<br/>照片·标签]
  B --> D[就诊与用药<br/>拍处方识别]
  D --> E[今日按顿打卡]
  C & D & E --> F[时间线 / 阶段 / 日历]
  F -->|大模型摘要，只陈述事实| G[给医生看]
```

- **以病程为中心**：记录、就诊、用药、打卡都挂在病程下面，时间线、日历、医生摘要都从同一份数据算出来。
- **记录方式跟着病程走**：疼痛类记强度和疼法；伤口类记宽不宽、拉扯感，疼痛可选。病程可以分阶段，摘要按阶段组织。
- **大模型只在服务端调用**：Key 不下发浏览器，发给模型的数据不含姓名和照片；模型不可用时自动退回本地规则，界面上会标明。
- **本地优先**：记录和照片都存在浏览器的 IndexedDB 里，并申请持久存储，避免被浏览器自动清理。

## 技术架构

| 层 | 选型 |
|---|---|
| 前端 | React 19 + TypeScript 7 + Vite 8，手写 CSS（移动端优先，桌面显示手机外框） |
| 3D 人体 | three.js 0.187，按顶点归到最近分区中心，81 个临床分区 |
| 大模型 | `@anthropic-ai/sdk` + zod 结构化输出（追问、医生摘要、处方识别），以 Vite 中间件挂在 `/api/ai/*` |
| 存储 | IndexedDB（记录整份存 `kv`，照片以 Blob 存 `photos`），旧版 localStorage 自动迁移 |

```
app/
  server/ai.ts             大模型接口：追问 / 摘要 / 处方识别，结构化输出 + 错误分类
  src/
    ai.ts                  前端调用 + 本地规则兜底
    store.tsx              全局状态、IndexedDB 读写、示例数据自动升级
    photoStore.ts          照片库（IndexedDB）与示例照片
    data/journey.ts        时间线分组、阶段、趋势、伤口状况、依从、总结句
    data/demo.ts           示例数据（3 位家人、6 个病程）
    data/shop.ts           好物与科普内容
    data/regions3d.ts      81 个 3D 临床分区
    three/BodyScene.ts     three.js 场景：分区、拾取、标记、手绘线
    components/            3D 人体、身体图编辑、日历、趋势图、照片、用药表单
    screens/               病程 / 新建 / 详情 / 记一条 / 就诊 / 用药 / 今日 / 日历 / 好物 / 给医生看 / 我的
  public/
    models/body.glb        3D 人体模型（CC BY 4.0）
    demo/                  示例照片（gen/ 与 zhou/ 为 AI 示意图，shop/ 为商品图）
  legacy/                  旧版页面（不参与编译）
docs/
  方案-v1.1-修订稿.md       产品方案
  screenshots/             README 截图
```

## 本地运行

```bash
cd app
npm install
npm run dev        # http://localhost:5173 ；手机在同一局域网内用终端里显示的 Network 地址访问
npm run build
```

大模型功能需要在启动 `npm run dev` 的终端里配置环境变量（见 `app/.env.example`），不配置也能运行，会自动退回本地规则：

| 变量 | 用途 | 去哪申请 |
|---|---|---|
| `ANTHROPIC_API_KEY` | 调用 Claude（追问、摘要、处方识别） | https://console.anthropic.com/ |
| `ANTHROPIC_AUTH_TOKEN` + `ANTHROPIC_BASE_URL` | 走代理网关时使用，与上面二选一 | 你的网关提供方 |

数据只存在当前浏览器里。底部"我的"可以切换家人、"恢复示例"或"清空记录"。示例数据改版（`DEMO_VERSION`）时会自动换成新版示例，自己建的病程和记录不受影响。

**本机真实照片**：把同名照片放进 `app/public/demo/private/zhou/`（已在 `.gitignore` 里），App 会优先显示它们，仓库里则是示意图。

## 路线图

- [x] 对话式新建病程 + 3D 人体标注
- [x] 疼痛 / 伤口两种记录方式、分阶段、自定义标签
- [x] 处方识别、按顿打卡、日历
- [x] 大模型医生摘要（分阶段）、可打印
- [x] 好物与科普（演示）
- [ ] 记录习惯：每日轻提醒、阶段小结回顾、和上一阶段对比的正反馈
- [ ] 系统推送（用药、复诊）
- [ ] 账号、云端备份、家人共享与授权
- [ ] 大模型接口迁到独立后端（鉴权、限流），部署在线体验

## 复用与致谢

- 3D 人体模型 `app/public/models/body.glb`："Male base muscular anatomy" by CharacterZone，**CC BY 4.0**，取自 [RehabMate](https://github.com/HUANGCHIHHUNGLeo/RehabMate)（MIT）。分区方法参考了它的 `muscles.js`，分区坐标按模型几何切片实测重新标定（开发时可打开 `/calib.html` 查看）。
- 交互参考：Hurtly（部位时间线、"今天不疼"打卡、可打印报告）、常见疼痛记录小程序（点状 / 片状 / 线状 / 放射四种形态）。
- 好物页商品图来自公开电商页面，仅用于原型演示，版权归原商家所有；示例中其余病人照片为 AI 生成。

## 原型的已知限制

- 大模型接口挂在 Vite 开发 / 预览服务器上，正式上线需要独立后端，并补上鉴权和限流。
- 3D 分区是按体表划分的示意区域，不是解剖学定位；只有一个男性模型。
- 3D 打包后约 980 KB（gzip 后 268 KB），模型文件 4 MB，首次加载在弱网下会慢。
