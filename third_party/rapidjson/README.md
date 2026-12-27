# RapidJSON 1.1.0（构建 occt-wasm WASM 时编入的 JSON 库）

- 组件：RapidJSON 1.1.0（`https://github.com/Tencent/rapidjson`，tag `v1.1.0`）
- 许可证：MIT（文本见 `vendor/occt-wasm/LICENSE_RAPIDJSON.txt`，随产品分发）
- 用途：OCCT / occt-wasm 的 STEP 读取路径（`-DUSE_RAPIDJSON=ON`）把它编入 `occt-wasm.wasm`。
- 本目录保留的文件：
  - `rapidjson-v1.1.0.tar.gz`：上游 `v1.1.0` tag 的自动生成源码 tarball（1,019,402 B；SHA-256 `bf7ced29704a1e696fbccf2a2b4ea068e7774fa37f6d7dd4039d0787f8bed98e`）。上游 `scripts/fetch-rapidjson.sh` 也是从该 URL 拉取、只取 `include/`；这里把它存档以固定内容。
  - `rapidjson-1.1.0-const-member.patch`：上游 `scripts/fetch-rapidjson.sh` 对 `include/rapidjson/document.h` 所打补丁的等价统一 diff（const-member 赋值 → placement-new，原因：RapidJSON 1.1.0 的 const-member 赋值在较新 Clang 下失败）。
  - `SHA256SUMS.txt`：上述两个文件的 SHA-256。

## 如何得到构建用的头文件

上游方式（`docs/THIRD_PARTY/OCCT_WASM_BUILD.md` §5.1）：在 occt-wasm 源码根运行 `bash scripts/fetch-rapidjson.sh`，它会下载同一 tarball 的 `include/` 到 `3rdparty/rapidjson/include` 并用 sed 应用同一处修改（脚本对修改前后字符串做硬断言）。

离线/可复核方式：解压本目录 `rapidjson-v1.1.0.tar.gz`，把 `rapidjson-1.1.0/include` 复制为构建目录的 `3rdparty/rapidjson/include`，再应用 `rapidjson-1.1.0-const-member.patch`（`git apply -p1` 或等价方式）。

- 修改记录：RapidJSON 源码仅这一处修改（上游 occt-wasm 的补丁，非 Casting Toolbox 修改）；RapidJSON 版权与 MIT 许可声明保留在源码文件头与 `LICENSE_RAPIDJSON.txt`。
