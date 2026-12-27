# OCCT 对应源码归档（Open CASCADE Technology 8.0）

本目录是 Casting Toolbox 所分发的 **OCCT（Open CASCADE Technology）对应源码**归档，供用户获取、审阅并按需重建（LGPL-2.1-only WITH OCCT-exception-1.0）。

| 项 | 值 |
|---|---|
| 组件 | Open CASCADE Technology（OCCT）**8.0** |
| 上游仓库 | https://github.com/andymai/OCCT （occt-wasm 的 `occt` 子模块）与 https://github.com/Open-Cascade-SAS/OCCT |
| 提交 | `a9620f61e167ebaef90a15d61d25ebe00a6a8720`（2026-11-25；两个仓库同一 commit，tree SHA `0dbdc4b77f916f7d4d4de4297e96dc6207f60e12`） |
| 归档文件 | `occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz` |
| 大小 / 文件数 | 45,204,102 B（43.1 MiB） / **35,453 个文件**（GitHub 在该 commit 处自动生成的源码 tarball；树内无 git 子模块） |
| SHA-256 | `f53aa11f2cc6d2c8803ddbe431fc15869121c8653ac3eb6568dc81e71ba62365` |
| 获取时间 | 2026-12-27（UTC） |

解压后得到顶层目录 `OCCT-a9620f61e167ebaef90a15d61d25ebe00a6a8720/`。

> 说明：Windows 便携包（ZIP）只随附本说明、许可证原文副本与 `SHA256SUMS.txt`，不包含大体积源码归档本身；请从本仓库/网页版的 `third_party/occt/` 或上面的上游地址下载归档。

## 获取与校验

```bash
sha256sum -c SHA256SUMS.txt          # 或 Windows: certutil -hashfile <file> SHA256
tar -xzf occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz
```

- 也可从上游 GitHub 按同一 commit 下载：`https://github.com/Open-Cascade-SAS/OCCT/archive/a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz`（或 `andymai/OCCT` 同 commit；同一 tree，内容一致）。
- 或用 git：`git clone https://github.com/andymai/OCCT && cd OCCT && git checkout a9620f61e167ebaef90a15d61d25ebe00a6a8720`。
- GitHub 自动生成的 tarball 字节可能随时间被重新压缩；本目录存档的是 2026-12-27 实际下载并校验的版本（SHA-256 见上）。上游 `occt-wasm` 的 `occt` 子模块固定在同一 commit。

## 许可证与版权

- OCCT 依据 **LGPL-2.1-only WITH OCCT-exception-1.0** 提供。
- 原始许可证与例外文本保存在源码归档根目录（未作任何修改），并在本目录附逐字节副本：
  - `LICENSE_LGPL_21.txt`（26,434 B，SHA-256 `e237fa56668030e9…`，与 `vendor/occt-wasm/LICENSE_LGPL_21.txt` 一致）
  - `OCCT_LGPL_EXCEPTION.txt`（663 B，SHA-256 `04580a884ea6cea2…`，与 `vendor/occt-wasm/OCCT_LGPL_EXCEPTION.txt` 一致）
- 上游源码文件头中的版权声明（`Copyright (c) … OPEN CASCADE SAS`）原样保留。
- **本归档不是 Casting Toolbox 自己的 MIT 代码，也不以 MIT 重新许可**；Casting Toolbox 自身代码的 MIT 许可不适用于本归档。
- 本目录与归档用于履行 OCCT 对应用户获取对应源码的义务；是否为某项分发形式所需的全部措施属法律判断，不构成法律意见。

## 构建与替换

- 从源码构建 WASM：`docs/THIRD_PARTY/OCCT_WASM_BUILD.md`
- 用自行构建的 WASM 替换产品内运行时：`docs/THIRD_PARTY/OCCT_WASM_REPLACE.md`
- 上游构建来源记录：`vendor/occt-wasm/SOURCE.txt`
- 说明：构建时应把归档解压到独立的构建目录后再修改（不要修改本目录归档）。
