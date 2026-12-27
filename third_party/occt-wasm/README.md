# occt-wasm 5.24.1 对应源码归档

- 组件：**occt-wasm 5.24.1**（TypeScript 包装 `ts/`、C++ facade `facade/`、Rust 构建工具 `xtask/`、构建脚本 `scripts/`、CI、测试）
- 上游：https://github.com/andymai/occt-wasm
- tag / commit：`v5.24.1` = `12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3`（2026-12-02）
- 归档文件：`occt-wasm-v5.24.1-12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3.tar.gz`
  - 5,564,064 B；190 个文件（tar 条目 220 = 190 文件 + 30 目录）；GitHub 在 commit 处自动生成
  - SHA-256：`eaba4c02e9c17171c380c062b75aae42409a971bb605e0023cf64df2cac8f96e`
- **注意**：归档内 `occt/` 是空目录（GitHub 自动 tarball 不含子模块）。对应的 OCCT 源码在 `third_party/occt/`（commit `a9620f61e167ebaef90a15d61d25ebe00a6a8720`，与 tag v5.24.1 的 `occt` 子模块一致，见 `.gitmodules`）。
- 许可证：`LICENSE-MIT`、`LICENSE-APACHE`（包装/构建工具：MIT OR Apache-2.0）；`LICENSE_RAPIDJSON.txt`、`crate/LICENSE_LGPL_21.txt`、`crate/OCCT_LGPL_EXCEPTION.txt`、`crate/SOURCE.txt`（构建产出的 WASM 含 OCCT，LGPL-2.1-only WITH OCCT-exception-1.0）。
- 说明：Windows 便携包（ZIP）只随附本说明与 `SHA256SUMS.txt`，不包含源码归档本身；归档请从本仓库/网页版的 `third_party/occt-wasm/` 或上游 GitHub tag 下载。
- 构建说明：`docs/THIRD_PARTY/OCCT_WASM_BUILD.md`；替换说明：`docs/THIRD_PARTY/OCCT_WASM_REPLACE.md`；RapidJSON 源码与补丁：`third_party/rapidjson/`。
