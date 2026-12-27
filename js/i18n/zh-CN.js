// ============================================================
// PHASE 72 · 中文词条表（zh-CN）
//
// 说明：**中文原文即 key** —— 代码里 `t('冒口设计')` 直接命中中文原文，
//   无需在此登记。本表只登记"语义 key"（全局导航 / 首页 / 设计中心骨架），
//   供 `t('nav.home')` 这类调用取中文基准值，同时作为 en-US.js 的对照清单。
// 规则：只放 UI 显示文案；不放工程数值、公式、单位、材料牌号等数据键。
// ============================================================
export default {
  /* ---- 全局导航 / 外壳 ---- */
  'app.subtitle': '开源铸造工具箱',
  'nav.home': '首页',
  'nav.homeTitle': '首页',
  'nav.calculators': '计算工具',
  'nav.calculatorsTitle': '计算工具',
  'nav.knowledge': '知识库',
  'nav.knowledgeTitle': '知识库',
  'nav.cases': '工程案例',
  'nav.casesTitle': '工程案例与经验：真实生产案例 · 失败经验 · 诊断过程 · 现场技巧',
  'nav.designCenter': '工艺设计中心',
  'nav.designCenterTitle': '铸造工艺设计中心：导入 STL → 自动分析 → 工艺计算',
  'nav.inspection': '工艺检测中心',
  'nav.inspectionTitle': '工艺检测中心：检查已经完成的铸造工艺设计',
  'nav.trial': '试用中',
  'nav.donate': '支持与资源',
  'nav.donateTitle': '支持与资源：支持方式 · 支持者展示 · 名单',
  'app.versionSuffix': ' · 完全离线 · 数据本地',
  'app.author': '🧑‍💻 作者：感谢每一天的生活',
  'app.qq': '💬 QQ 交流群：1106396422',
  'app.wechat': '📱 微信公众号：铸造工具箱',
  'app.mit': '💚 免费开源（MIT）· 永久免费',
  'app.group.product': '产品与下载',
  'app.group.contact': '作者与联系',
  'app.group.community': '社区',
  'app.group.openSource': '开源声明',
  'app.online': '🌐 在线使用',
  'app.github': '💻 GitHub 项目',
  'app.release': '发布版本',
  'app.link.online': '打开在线版',
  'app.link.github': '打开 GitHub 项目',
  'app.link.release': '查看 Releases',
  'app.communityNote': '加入 QQ 群或关注微信公众号，可了解产品更新动态，并获取国内下载方式与使用帮助。',
  'dev.unlocked': '🔓 开发者已解锁 · 点击锁定',
  'dev.lockTitle': '退出开发者模式',

  /* ---- 顶栏 ---- */
  'search.placeholder': '搜索材料、缺陷、标准、公式、计算工具…',
  'topbar.theme': '主题：自动 / 亮色 / 暗色',
  'topbar.themeAria': '切换主题',
  'topbar.about': '关于',
  'topbar.aboutTitle': '关于、许可与反馈',
  'topbar.feedback': '反馈',
  'topbar.feedbackTitle': '反馈与建议（已整合到「关于」窗口）',
  'topbar.guide': '使用说明',
  'topbar.guideTitle': '使用说明：当前页面功能说明、工程原理与判读',
  'guide.kicker': '使用说明 · 工程原理与当前页面情境',
  'guide.topicList': '使用说明目录',
  'guide.inputs': '输入 / 准备',
  'guide.steps': '操作步骤',
  'guide.results': '结果怎么读',
  'guide.notes': '注意事项与边界',
  'guide.warnings': '重要提示与适用边界',
  'guide.formulas': '关键公式与变量',
  'guide.faq': '常见问题',
  'guide.deep': '展开：更详细的说明',
  'guide.related': '相关章节',
  'guide.footer': '本说明对应当前程序实现；计算结果以对应页面、代码定义和实际工艺复核为准。',
  'feedback.title': '💬 反馈与建议',
  'lang.zh': '中文',
  'lang.en': 'English',
  'lang.switchTitle': '界面语言 / UI Language',

  /* ---- 生产场景条 ---- */
  'ctx.title': '🎯 生产场景',
  'ctx.edit': '✎ 编辑',
  'ctx.editTitle': '编辑生产场景',
  'ctx.clear': '🗑 清除',
  'ctx.clearTitle': '清除生产场景',
  'ctx.material': '🔩 材料',
  'ctx.line': '📐 造型线',
  'ctx.prod': '🏭 生产方式',
  'ctx.method': '⚙️ 铸造方法',
  'ctx.unspecified': '不指定',
  'ctx.modalHint': '记下你的生产场景（材料 / 造型线 / 生产方式 / 铸造方法）后：计算工具自动预填材质，搜索结果优先匹配场景卡片。工艺向导完成也会自动写入。',

  /* ---- 弹窗通用 ---- */
  'common.close': '关闭',
  'common.cancel': '取消',
  'common.save': '保存',
  'common.confirm': '确定',
  'common.ok': '知道了',
  'common.back': '← 返回',
  'common.example': '示例',
  'common.notice': '提示',
  // 英文界面下"技术说明/数据依据仍为中文"的说明行；中文界面为空（不显示任何东西）
  'note.zhOnly': '',
  // 知识库中文提示（仅英文界面显示；中文界面为空 = 不显示）
  'kb.zhOnly': '',

  /* ---- 长句（含标签/多变量，用语义 key 避免中文原文过长难对齐；中文基准值在此） ---- */
  'shr.note.anchor': '各方向按<b>自身绝对尺寸</b>在档位区间内锚定：≤{a}mm 取下限、≥{b}mm 取上限',
  'shr.note.combined': '综合比例 = 本档位<b>上限值</b>（即 {a}mm 以上大方向的值，偏保守）；各方向按尺寸锚定的细分值为 {b}~{c}%——两者<b>不同源</b>，改 X/Y/Z 尺寸会改变细分值，但只有方向差 ≥{d}% 才改为分方向放缩水。',
  'shr.note.range': '📖 <b>资料典型范围 {a}</b>：公开资料的常见量测值域（偏自由收缩口径），与工具档位值<b>用途不同、取值域可能不重叠，两者互不替代</b>——放尺以工具计算值为准，资料范围仅供工程核对。',
  'rma.note.b': 'RMA 是标准<b>最小</b>余量：考虑变形/错芯/清砂，工厂实际常按 <b>1.5~2 倍</b>留；重要面再放大 1~2 级。小加工面可按该面自身尺寸另查一档，但主加工面一律按最大轮廓尺寸。',
  'gel.velNote.target': '目标 {t} m/s{suffix}；v_final=Q/A_rec；内部 v_theory={v} m/s（诊断，PHASE 48-B）',
  'gel.velNote.notarget': '无目标材料（铸钢/铜仅显示）；企业 R7 审核：{type}式 ≤ {lim} m/s（参考）',

  /* ---- 设计中心热结状态条（3D 视口上方） ---- */
  'hs.badge.fake': '🔧 <b>DEBUG 模式</b>：真实算法未检出热结（{a}），当前显示 <b>Fake TEST-1/2</b> 验证显示链路',
  'hs.badge.ok': '🔴 检出 <b>{n}</b> 个热结 · 主热结 Mc = <b>{m} mm</b> · 已标记在 3D 模型中',
  'hs.badge.lowconf': '🟡 检出 <b>{n}</b> 个低置信度候选（{r}）· 仅供参考',
  'hs.badge.uniform': 'ℹ️ 未检出热结（{r}）——模型壁厚均匀时属正常，冒口按主体壁厚估算',
  'hs.badge.nocand': 'ℹ️ 未检出热结候选（{r}）——不等于不存在热节：复杂结构/薄特征可能超出采样能力；自动冒口按主体壁厚保守估算，建议人工复核',
  'hs.badge.insufficient': '⚠️ 热结分析未能完成（{r}）——自动冒口建议已阻止。请人工输入热节模数 Mc，或检查模型/网格质量后重新导入',
  'hs.badge.lowconf.short': '🟡 检出 {n} 个低置信候选 · 自动建议仅供参考',
  'hs.badge.uniform.short': 'ℹ️ 未检出热结（壁厚均匀）· 冒口按主体壁厚估算',
  'hs.badge.nocand.short': 'ℹ️ 未检出热结候选 · 自动冒口按主体壁厚估算，建议复核',
  'hs.badge.insufficient.short': '⚠️ 热结分析未完成 · 自动冒口建议已阻止，请人工输入 Mc',
  'hs.badge.manual': 'ℹ️ 未导入 STL（手动模式）——请在冒口设计中手动输入热节模数 Mc',

  /* ---- 结果中心长句 ---- */
  'res.riser.campbell': '📌 Campbell 提示：冒口加在热节正上方会在接头处汇集金属、形成新的热节，需很大模数（≥2×）且易冒口下缩松；错位放热节侧上方（L/C 形连接）模数需求小得多（约 1.33×）。顶置大冒口仍缩松常是位置问题——布置时优先侧上方错位接入。',
  /* 149 §二.2：指路文案必须指向**真实存在**的入口 ——「参数与执行条件 → 冒口参数」
     在 145/146 轮已被删除，现入口是顶栏「⚙️ 分析条件与工艺参数」→ B 冒口设计。 */
  'res.riser.multiNote': 'ℹ️ 已按您选择的热结分别给出冒口方案（每个热结独立校核模数与补缩体积）；未勾选的热结未计算，如需补缩请在「分析条件与工艺参数 → B 冒口设计」中勾选（每个热结的 Mc 也可在那里逐项修改）。V1 不做 feed-zone 分区补缩自动划分。',
  'res.vent.tooMany': '<b>孔数较多</b>（>40）：可按既有规则放大直径（如 ⌀4/⌀5）以减少孔数。',
  'riser.note.campbell': '📌 <b>Campbell 提示：冒口放哪里，比算多大更重要</b><br>冒口加在热节<b>正上方</b>会在接头处汇集金属、形成新的热节，冒口被迫做得非常大（模数 ≥ 2× 铸件）且易发"冒口下缩松"；<b>移到热节侧上方</b>（沿铸件壁延伸段错位接入，L/C 形连接），模数需求显著变小（L 形约 1.33× 即可）。<br>顶置大冒口仍缩松的件，常是<b>位置</b>问题而非尺寸问题：布置时优先让冒口避开热节正上方、错位接入。本工具按冒口直接连接热节计算（偏安全侧），侧上方错位布置时结果同样成立。',
  'riser.note.volSimplified': '说明：本体积校核按单冒口对整体铸件补缩的工程简化方法计算；大件、多热节或多冒口铸件应按实际补缩区域分别校核。',
  'riser.note.neckCoef': '（工程参考值：钢 1.1=皮肤凝固合金通则（ASM/Karsay）；铸铁 0.67~1.1 区间内取值；铝/铜直接高等级专用来源有限，按 1.0 工程参考保留）',
  'calc.listSub': '按工艺设计流程分类 · 独立高频工具 · 完全离线 · 数据本地。共 {n} 个（{g} 类）。',
  'sec.results': '计算结果',
  '{pos}浇注方向示意图': '{pos}浇注方向示意图',
  'diag.ho': 'Ho — 内浇道基准到上箱面的垂直距离',
  'diag.ph': 'ph — 铸件浇注方向高度（铸件底 → 铸件顶）',
  'diag.rh': 'rh — 冒口高出铸件顶面的距离（铸件顶 → 冒口顶）',
  'ρ={r} · 出品率 {a}~{b}%': 'ρ={r} · 出品率 {a}~{b}%',

  /* ---- 首页 ---- */
  'home.sub': '铸造工程师的开源瑞士军刀 · 完全离线 · 免费',
  'home.searchBtn': '🔍 搜索',
  'home.ctxHint': '设置后自动推荐对口的计算工具、常见缺陷和标准（工艺向导完成也会自动写入）',
  'home.apply': '应用',
  'home.clear': '清除',
  'home.viewTools': '查看工具推荐',
  'home.viewReco': '查看针对你的生产场景的推荐',
  'home.commonTools': '⚡ 常用工具',
  'home.forScenario': '🎯 针对你的生产场景',
  'home.wizard': '工艺向导',
  'home.wizardBeta': '试用版',
  'home.wizardDesc': '填几个数，一键生成浇注系统 + 冒口工艺建议报告，并自动记录生产场景',
  'home.nTools': '{n} 个',

  /* ---- 设计中心 ---- */
  'dc.title': '🧭 铸造工艺设计中心',
  'dc.sub': '导入 STL 自动理解铸件 → 选择需要的工艺分析 → 只补充必要参数 → 生成统一工艺结果',
  'dc.overview': '① 分析结果概览',
  'dc.overviewChip': '模型信息 · 只读（修改见 ③）',
  'dc.hotspotList': '② 热结列表',
  'dc.hotspotListChip': '点击定位',
  'dc.params': '③ 参数与执行条件',
  'dc.run': '🚀 开始工艺分析',
  'dc.results': '📋 工艺分析结果',
  'dc.steps': '设计步骤',   // V2.0-P1-01 D3：左栏步骤卡标题

  /* ---- 弹窗正文（较长，用 data-i18n-html 整体替换；中英各自完整文本，单一来源） ---- */
  'feedback.body': `<p>👋 你好，谢谢你在使用 <b>Casting Toolbox</b>。这个工具箱完全开源、永久免费。</p>
      <p>如果你发现 bug、数据错误，或希望新增功能，欢迎通过以下任一方式反馈：</p>
      <p><b>GitHub Issues：</b><a href="https://github.com/thezhazhe/CastingToolbox/issues" target="_blank" rel="noopener noreferrer">github.com/thezhazhe/CastingToolbox/issues</a><br>
         <b>邮箱：</b><a href="mailto:320451242@QQ.COM">320451242@QQ.COM</a></p>
      <p>请尽量附上：使用的工具或页面 / 输入了什么 / 期望得到什么 / 实际得到什么；有截图、报错文本或可复现步骤更好。请勿上传含保密信息的模型或数据，除非已获授权。</p>
      <p>本工具不会自动上传模型、计算结果或本地文件；反馈只通过你手动选择的 GitHub 或邮箱发送。</p>
      <p>每一条反馈我都会认真看。再次谢谢你，愿咱们的铸造行业越走越亮 🌟</p>`,
  'STEP/STP 转换使用 Open CASCADE Technology（OCCT，LGPL-2.1 + OCCT Exception）。': 'STEP/STP 转换使用 Open CASCADE Technology（OCCT，LGPL-2.1 + OCCT Exception）。',
  '查看许可与源码': '查看许可与源码',
  'about.title': '📄 关于 Casting Toolbox',
  'about.body': `<div class="about-sec">
      <p>🧑‍💻 <b>作者：</b>感谢每一天的生活<br>
         📮 <b>联系：</b>320451242@QQ.COM · THEZHAZHE@gmail.com<br>
         💬 <b>社区：</b>QQ 交流群 1106396422 · 微信公众号「铸造工具箱」<br>
         🏷️ <b>版本：</b>v2.3.0 · 完全离线 · 数据全部在本地，不上传任何服务器</p>
      <p><button type="button" class="about-feedback-jump" data-about-feedback-jump>💬 反馈与建议 →</button></p>
    </div>
    <div class="about-sec">
      <h4>🧭 软件定位</h4>
      <p><b>Casting Toolbox</b> 是完全开源、免费的轻量化铸造工程辅助工具，面向铸造工艺设计和现场工程计算。它位于 Excel 和专业铸造仿真软件之间：提供日常计算、STL 几何辅助分析和可追溯的工程参考；不是完整的铸造凝固过程数值模拟软件，不替代 CAE 或完整工艺设计。</p>
    </div>
    <div class="about-sec">
      <h4>🧰 主要功能与使用边界</h4>
      <p><b>主要功能：</b>15 个计算器（浇注系统、冒口、冷铁、开箱、收缩、加工余量、公差、结构工艺性、配料、出品率等）；工艺设计中心（STL/STEP 导入 → 几何/热结 → 冒口/浇注 → 结果）；可选 STEP/STP 本地转换（occt-wasm）；工程案例参考；180 张带出处与可信度标记的知识卡。</p>
      <p><b>使用边界：</b>结果是工程辅助参考；不同功能适用条件不同。材料、铸型、浇注、孕育、设备和生产数据仍需工程师确认，投产前请做首件/试浇验证。</p>
    </div>
    <div class="about-sec">
      <h4>📜 项目与许可</h4>
      <p><b>项目与许可：</b><a href="https://github.com/thezhazhe/CastingToolbox" target="_blank" rel="noopener noreferrer">GitHub 项目</a> · <a href="https://github.com/thezhazhe/CastingToolbox/releases" target="_blank" rel="noopener noreferrer">Releases</a> · <b>MIT 许可</b>（见 LICENSE）。MIT 许可允许使用、复制、修改、合并、发布、分发、再许可及销售；分发时须保留版权声明与本许可声明（禁止删除或篡改版权与作者署名）。无额外限制。</p>
      <p><b>第三方组件：</b>可选的 STEP/STP 导入使用 occt-wasm 5.24.1、Open CASCADE Technology（LGPL-2.1 WITH OCCT-exception-1.0）和 RapidJSON；准确版本、源码位置和许可证文本见 <a href="third-party-notices.html" target="_blank" rel="noopener noreferrer">第三方开源组件与许可</a>。项目自身代码采用 MIT 许可。</p>
      <details class="about-occt" id="aboutOcct">
        <summary>Open CASCADE Technology（OCCT）许可与源码</summary>
        <p><b>OCCT：</b>本软件的可选 STEP/STP 本地转换使用 <b>Open CASCADE Technology（OCCT）8.0</b>（经 occt-wasm 5.24.1 编译为 WebAssembly；源码提交 <code>a9620f61e167ebaef90a15d61d25ebe00a6a8720</code>）。OCCT 依据 <b>GNU LGPL 2.1</b> 与 <b>Open CASCADE Exception 1.0</b>（LGPL-2.1-only WITH OCCT-exception-1.0）提供；版权声明：Copyright (c) OPEN CASCADE SAS（源码文件头部版权年份因文件而异，例如 Copyright (c) 1999-2014 / 2025 / 2026 OPEN CASCADE SAS，详见随附源码）（以源码文件头与随附许可证原文为准）。本软件使用 OCCT 提供的功能；你依据 OCCT 许可证享有的权利，不因本软件自身采用 MIT 许可而改变。</p>
        <p><b>许可证原文：</b><a href="vendor/occt-wasm/LICENSE_LGPL_21.txt" target="_blank" rel="noopener noreferrer">LGPL 2.1 全文</a> · <a href="vendor/occt-wasm/OCCT_LGPL_EXCEPTION.txt" target="_blank" rel="noopener noreferrer">OCCT Exception 1.0</a> · <a href="vendor/occt-wasm/SOURCE.txt" target="_blank" rel="noopener noreferrer">上游构建来源记录</a></p>
        <p><b>对应源码：</b><a href="third_party/occt/README.md" target="_blank" rel="noopener noreferrer">OCCT 对应源码归档（SHA-256 与获取方式）</a> · <a href="third_party/occt-wasm/README.md" target="_blank" rel="noopener noreferrer">occt-wasm 5.24.1 源码归档</a></p>
        <p><b>构建与替换：</b><a href="docs/THIRD_PARTY/OCCT_WASM_BUILD.md" target="_blank" rel="noopener noreferrer">从源码构建 OCCT / occt-wasm WASM</a> · <a href="docs/THIRD_PARTY/OCCT_WASM_REPLACE.md" target="_blank" rel="noopener noreferrer">替换为自行构建的 OCCT WASM</a> · <a href="third-party-notices.html" target="_blank" rel="noopener noreferrer">全部第三方组件与许可证</a></p>
        <p class="about-occt-note">以上为来源与许可信息记录，不构成法律意见。</p>
      </details>
    </div>
    <div class="about-sec about-feedback" id="aboutFeedback" data-about-feedback>
      <h4>💬 反馈与建议</h4>
      <p>👋 你好，谢谢你在使用 <b>Casting Toolbox</b>。这个工具箱完全开源、永久免费。</p>
      <p>如果你发现 bug、数据错误，或希望新增功能，欢迎通过以下任一方式反馈：</p>
      <p><b>GitHub Issues：</b><a href="https://github.com/thezhazhe/CastingToolbox/issues" target="_blank" rel="noopener noreferrer">github.com/thezhazhe/CastingToolbox/issues</a><br>
         <b>邮箱：</b><a href="mailto:320451242@QQ.COM">320451242@QQ.COM</a> · <a href="mailto:THEZHAZHE@gmail.com">THEZHAZHE@gmail.com</a></p>
      <p>请尽量附上：使用的工具或页面 / 输入了什么 / 期望得到什么 / 实际得到什么；有截图、报错文本或可复现步骤更好。请勿上传含保密信息的模型或数据，除非已获授权。</p>
      <p>本工具不会自动上传模型、计算结果或本地文件；反馈只通过你手动选择的 GitHub 或邮箱发送。</p>
      <p>每一条反馈我都会认真看。再次谢谢你，愿咱们的铸造行业越走越亮 🌟</p>
    </div>
    <div class="about-sec">
      <p>⚠️ <b>免责声明：</b>本工具按“现状”提供；作者不对其正确性或任何使用后果承担责任。推荐结果请结合本厂工艺复核。</p>
    </div>`,
  'dev.title': '🔓 开发者解锁',
  'dev.hint': '工艺资料库三级树仅供后台维护浏览。<br>输入开发者密码解锁：',
  'dev.passPlaceholder': '请输入密码',
  'dev.unlock': '解锁',
  'donate.lightboxTip': '点击任意处关闭 · 金额随意 ☕',
};
