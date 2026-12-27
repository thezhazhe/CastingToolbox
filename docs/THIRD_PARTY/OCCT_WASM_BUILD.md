# OCCT / occt-wasm 构建说明（对应源码、工具链与可复现步骤）

> 适用产品：Casting Toolbox V2.3.0 的可选 STEP/STP 转换运行时 `vendor/occt-wasm/`。
> 源码归档：`third_party/occt/`（OCCT 8.0）、`third_party/occt-wasm/`（occt-wasm 5.24.1）、`third_party/rapidjson/`（RapidJSON 1.1.0 + 补丁）；已归档 tarball 的内含顶层目录名分别为 `OCCT-a9620f61…`、`occt-wasm-12d2e808…`、`rapidjson-1.1.0`。
> 本文件是第三方组件的来源与构建记录，**不是法律意见**；许可证义务与合规判断见 `THIRD_PARTY_NOTICES.md`、`THIRD_PARTY_MANIFEST.md`。
> 替换方式见 [OCCT_WASM_REPLACE.md](OCCT_WASM_REPLACE.md)。文末有英文摘要（English summary）。

## 1. 版本与对应源码（事实）

| 项目 | 值 |
|---|---|
| 产品内运行时 | `vendor/occt-wasm/`：9 个运行时文件 + 6 个许可证/来源文件，与 npm `occt-wasm@5.24.1` 逐字节一致（2026-12-27 核对）；本地 `NOTICE.md` 为来源记录 |
| WASM | `vendor/occt-wasm/occt-wasm.wasm` = 21,459,831 B，SHA-256 `c668d71f913c16d2659262e477de5dc0e76129f78c7b610ac88e594a3fb9fb6b` |
| occt-wasm 源码 | tag `v5.24.1` = commit `12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3`（2026-12-02），仓库 https://github.com/andymai/occt-wasm ；归档 `third_party/occt-wasm/occt-wasm-v5.24.1-12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3.tar.gz`（5,564,064 B（5.3 MiB），190 个文件，SHA-256 `eaba4c02e9c17171c380c062b75aae42409a971bb605e0023cf64df2cac8f96e`） |
| OCCT 源码 | commit `a9620f61e167ebaef90a15d61d25ebe00a6a8720`（2026-11-25；occt-wasm 的 `occt` 子模块，`https://github.com/andymai/OCCT`；**同一 commit 与同一 tree `0dbdc4b77f916f7d4d4de4297e96dc6207f60e12` 也存在于上游** `https://github.com/Open-Cascade-SAS/OCCT`）；OCCT 版本 **8.0**（源码 `adm/cmake/version.cmake`：`OCC_VERSION_MAJOR 8 / MINOR 0 / MAINTENANCE 2`，即 8.0.2；WASM 自报 "Open CASCADE Technology 8.0"）；源码文件头版权声明年份因文件而异（如 `Copyright (c) 1999-2014 OPEN CASCADE SAS`、`Copyright (c) 2025 OPEN CASCADE SAS`、`Copyright (c) 2026 OPEN CASCADE SAS`），原样保留；归档 `third_party/occt/occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz`（45,204,102 B（43.1 MiB），35,453 个文件，SHA-256 `f53aa11f2cc6d2c8803ddbe431fc15869121c8653ac3eb6568dc81e71ba62365`） |
| RapidJSON | 1.1.0（`https://github.com/Tencent/rapidjson` tag `v1.1.0`），由 occt-wasm 的 `scripts/fetch-rapidjson.sh` 拉取并给 `document.h` 打一个 const-member 赋值补丁后编入 WASM（见 §6） |
| 上游构建镜像 | `Dockerfile.builder`：`FROM emscripten/emsdk:5.0.3` + cmake + ninja-build + Rust 1.95（`rust-toolchain.toml`）；CI 使用 `ghcr.io/andymai/occt-wasm-builder:latest` 并逐文件比对镜像内 OCCT `src/ adm/ CMakeLists.txt` 与子模块一致 |
| emsdk | 5.0.3；emscripten-releases hash `065bfade0ee2c02138b83cb10049d8be95e146b6`（来自 `emscripten-core/emsdk` 的 `emscripten-releases-tags.json`）；Windows 包地址见 §7 |

> 对应关系说明：`vendor/occt-wasm/` 与 npm `occt-wasm@5.24.1` 逐字节一致（tarball integrity `sha512-1i0waZSlsYxZQbUwjkRJfz/TWmBWmRX4RG2SHpttpRRmVGOh/T6bE7HCcQGHU9PKPBzUaeE/c2tMtq11Vbe+9g==`，SHA-256 `3ff7f36a…`）；npm tarball 的 `SOURCE.txt` 指明构建来源为 tag `v5.24.1` + OCCT commit `a9620f61…`；WASM 二进制内自报字符串 "Open CASCADE Technology 8.0"、`/workspace/occt/src/...`、`/emsdk/...`，与上游 `Dockerfile.builder` 的 `WORKDIR /workspace` + `/workspace/occt` 一致。本项目的重建验证记录见 §8。

## 2. 获取对应源码

三种方式等价（推荐用归档，避免 GitHub 自动生成 tarball 被重新压缩/变更）：

1. **随仓库归档（推荐）**
   - `third_party/occt/occt-8.0-a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz`（解压得到 `OCCT-a9620f61e167ebaef90a15d61d25ebe00a6a8720/`）
   - `third_party/occt-wasm/occt-wasm-v5.24.1-12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3.tar.gz`（解压得到 `occt-wasm-12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3/`）
   - 校验：`third_party/occt/SHA256SUMS.txt`、`third_party/occt-wasm/SHA256SUMS.txt`。
   - 归档内 `LICENSE_LGPL_21.txt`（SHA-256 `e237fa56668030e9…`）与 `OCCT_LGPL_EXCEPTION.txt`（`04580a884ea6cea2…`）为 OCCT 原始许可证文本，未改动；`third_party/occt/` 另附有同样的副本。
2. **上游 GitHub（按 commit/tag）**
   - OCCT：`https://github.com/Open-Cascade-SAS/OCCT/archive/a9620f61e167ebaef90a15d61d25ebe00a6a8720.tar.gz`（或 `andymai/OCCT` 同 commit）
   - occt-wasm：`https://github.com/andymai/occt-wasm/archive/12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3.tar.gz`（tag `v5.24.1`）
   - 注意：GitHub 的自动 tarball 不含子模块；occt-wasm 仓库的 `occt/` 子模块内容需另按上面的 OCCT commit 下载。归档目录名即 GitHub 自动生成的名字。
3. **git**
   ```bash
   git clone https://github.com/andymai/occt-wasm && cd occt-wasm
   git checkout v5.24.1            # 12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3
   git submodule update --init     # occt/ → a9620f61e167ebaef90a15d61d25ebe00a6a8720
   ```

OCCT 归档不含任何子模块（commit tree 中无 gitlink）；occt-wasm 归档的 `occt/` 是空目录（子模块需单独获取，见上）。**不要修改归档里的 OCCT 原始源码**；要改请复制到你的构建目录后再改。

## 3. 工具链

| 工具 | 版本 | 说明 |
|---|---|---|
| Emscripten / emsdk | **5.0.3** | 上游 `Dockerfile.builder` 的 `FROM emscripten/emsdk:5.0.3`；提供 `emcc`/`em++`/`emcmake` 与 `wasm-opt`（`upstream/bin/wasm-opt`） |
| Rust | **1.95**（`rust-toolchain.toml`） | 仅 `cargo xtask …` 需要；只做一次构建的话可不用 Rust（见 §7 手工步骤，`facade/generated/{kernel,bindings}.cpp` 已随源码提交） |
| CMake | 上游 Dockerfile 用发行版包（本次重建用 CMake 4.5.1） | OCCT + 生成 Ninja 工程 |
| Ninja | 上游 Dockerfile 用发行版包（本次重建用 Ninja 1.13.2） | `cmake -G Ninja` |
| Node.js / npm | 上游 CI `build-wasm.yml` 用 Node 22（npm ci） | 只用于 TypeScript 包装构建与测试（`ts/`）；构建 WASM 本身不需要 Node 包 |
| 操作系统 | 上游为 Linux 容器（`emscripten/emsdk:5.0.3`，x86_64） | GitHub Actions `ubuntu-latest` 容器 |

## 4. 上游官方构建方法（推荐复现路径）

### 4.1 路径 A：`cargo xtask`（上游 `SOURCE.txt` / README 的步骤）

```bash
git clone https://github.com/andymai/occt-wasm
cd occt-wasm
git checkout v5.24.1                 # 12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3
git submodule update --init          # occt/ @ a9620f61e167ebaef90a15d61d25ebe00a6a8720
npm ci && (cd ts && npm ci)          # 仅 TS 包装构建/测试需要
bash scripts/fetch-rapidjson.sh      # 拉取 RapidJSON 1.1.0 + 打补丁 → 3rdparty/rapidjson/include
cargo xtask build-occt               # OCCT 静态库（约 50 分钟量级，取决于核数）
cargo xtask build --release          # facade + 链接 + wasm-opt → dist/occt-wasm.{js,wasm}
cd ts && npm run build               # TypeScript 包装（prebuild: scripts/copy-wasm.sh）→ ts/dist/
```

`cargo xtask build --release` 实际执行（见 `xtask/src/build.rs`）：

1. 若 `occt/build` 下找不到静态库则执行 `build_occt()`（即 `emcmake cmake .. -G Ninja …` + `cmake --build . --parallel`，参数见 §5.2）；
2. 若 `facade/generated/kernel.cpp` 不存在则运行 codegen（归档里已提交 `facade/generated/{kernel.cpp,bindings.cpp}`，无需重新生成）；
3. 编译 `facade/src/*.cpp` + `facade/generated/*.cpp`（排除 `wasi_*`，见 §5.3）；
4. 用 `em++` 链接（排除未用到的 OCCT 静态库，§5.4）→ `dist/occt-wasm.js` + `dist/occt-wasm.wasm`；
5. 给 glue 打 bundler 补丁（§6.2）；
6. `--release` 时运行 `wasm-opt`（§5.6）。

### 4.2 路径 B：上游 CI / 构建镜像

`build-wasm.yml` 在容器 `ghcr.io/andymai/occt-wasm-builder:latest` 中运行：镜像已烘焙 OCCT 静态库（`/workspace/occt/build`）与 `/workspace/3rdparty`；CI 先执行

```bash
for input in src adm CMakeLists.txt; do diff -rq "/workspace/occt/$input" "occt/$input" || exit 1; done
```

确保镜像内 OCCT 源码与子模块一致，然后 `cp -r /workspace/occt/build occt/build; cp -r /workspace/3rdparty 3rdparty; npm ci; (cd ts && npm ci); cargo xtask build --release; (cd ts && npm run build)`。
注意：镜像标签是**可变的 `latest`**（`scripts/builder-image.sh` 推送 `:latest` 与按 OCCT 短哈希的 tag），没有 digest 锁定；可靠性依赖上述源码比对步骤。

### 4.3 路径 C：Dockerfile（整机构建）

`Dockerfile`：`FROM emscripten/emsdk:5.0.3`，安装 cmake/ninja/ccache，Rust 1.95，`npm ci`，`bash scripts/fetch-rapidjson.sh`，按 §5.2 的 cmake 命令构建 OCCT 静态库，安装 xtask/crate，`cargo xtask build --release`，`cd ts && npm run build`，最后 `cd ts && npx vitest run`。

## 5. 构建参数明细（来自 `xtask/src/build.rs` 与 `Dockerfile.builder`）

### 5.1 RapidJSON

- 来源：`https://github.com/Tencent/rapidjson/archive/refs/tags/v1.1.0.tar.gz`（只取 `include/`）。本仓库已把 2026-12-27 下载的同一 tarball（SHA-256 `bf7ced29704a1e696fbccf2a2b4ea068e7774fa37f6d7dd4039d0787f8bed98e`）与补丁 diff 存档在 `third_party/rapidjson/`（见其 `README.md`）。
- 补丁（`scripts/fetch-rapidjson.sh`，sed 修改 `3rdparty/rapidjson/rapidjson/document.h`）：
  - 原：`GenericStringRef& operator=(const GenericStringRef& rhs) { s = rhs.s; length = rhs.length; }`
  - 改为：`GenericStringRef& operator=(const GenericStringRef& rhs) { this->~GenericStringRef(); new (this) GenericStringRef(rhs); return *this; }`
  - 原因（脚本注释）：RapidJSON 1.1.0 的 const-member 赋值在较新 Clang 下失败，改用 placement-new。脚本对旧字符串/补丁结果做硬断言。
- 输出目录：`<occt-wasm>/3rdparty/rapidjson/include`，通过 `-D3RDPARTY_RAPIDJSON_INCLUDE_DIR=…` 传给 OCCT。

### 5.2 OCCT 静态库（`build_occt()` / `Dockerfile.builder`）

在 `occt/build` 目录（`cd occt/build`）：

```bash
emcmake cmake .. \
  -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_MODULE_FoundationClasses=TRUE \
  -DBUILD_MODULE_ModelingData=TRUE \
  -DBUILD_MODULE_ModelingAlgorithms=TRUE \
  -DBUILD_MODULE_DataExchange=TRUE \
  -DBUILD_MODULE_ApplicationFramework=TRUE \
  -DBUILD_MODULE_Visualization=FALSE \
  -DBUILD_MODULE_Draw=FALSE \
  -DBUILD_LIBRARY_TYPE=Static \
  -DUSE_FREETYPE=OFF \
  -DUSE_RAPIDJSON=ON \
  -D3RDPARTY_RAPIDJSON_INCLUDE_DIR=<绝对路径>/3rdparty/rapidjson \
  -DCMAKE_C_FLAGS="-fwasm-exceptions -O3 -msimd128 -DIGNORE_NO_ATOMICS=1 -DOCCT_NO_PLUGINS" \
  -DCMAKE_CXX_FLAGS="-fwasm-exceptions -O3 -msimd128 -DIGNORE_NO_ATOMICS=1 -DOCCT_NO_PLUGINS" \
  -Wno-dev
cmake --build . --parallel
```

- 静态库输出目录：`occt/build/lin32/clang/lib/*.a`（Emscripten 目标被 OCCT 识别为 32 位 Linux；`xtask/src/util.rs::find_occt_lib_dir` 的查找顺序：`lin32/clang/lib` → `lin/clang/lib` → `wasm32/clang/lib` → `lib`）。
- 已跳过配置：若 `occt/build/build.ninja` 已存在，`cargo xtask build-occt` 不会重新 configure。

### 5.3 C++ facade 编译（`compile_facade()`）

- 源文件：`facade/src/*.cpp`（`kernel.cpp`、`thread_groove.cpp`）+ `facade/generated/*.cpp`（`kernel.cpp`、`bindings.cpp`；排除 `wasi_*` 前缀文件，`wasi_exports.cpp` 属 WASI crate 构建）；按文件名排序保证顺序稳定。
- 头文件：`-I occt/build/include/opencascade -I facade/include`
- 每条命令：

```bash
em++ -std=c++17 -fwasm-exceptions -O3 -msimd128 \
  -DIGNORE_NO_ATOMICS=1 -DOCCT_NO_PLUGINS \
  -I<root>/occt/build/include/opencascade -I<root>/facade/include \
  -w -c <src>.cpp -o <root>/build/<name>.o
```

- 增量：`build/<name>.o` 比 `.cpp` 与所有 `facade/include/**` 头文件都新时跳过（生成的 `kernel.cpp` 输出名带 `gen_` 前缀：`gen_kernel.o`、`gen_bindings.o`）。

### 5.4 链接（`link_wasm()`，`em++`）

从 `occt/build/lin32/clang/lib/` 收集全部 `*.a`（排序保证顺序确定），排除下列未使用的静态库：

```
libTKDEIGES.a  libTKStd.a  libTKStdL.a  libTKBin.a  libTKBinL.a  libTKBinXCAF.a  libTKBinTObj.a
libTKXml.a  libTKXmlL.a  libTKXmlXCAF.a  libTKXmlTObj.a  libTKTObj.a  libTKDEVRML.a  libTKDEOBJ.a
libTKDEPLY.a  libTKDECascade.a  libTKXMesh.a  libTKFeat.a  libTKHelix.a
```

（`TKV3d`/`TKService` 不排除：`TKXCAF` 依赖其中符号；`TKDEIGES` 有意排除，STEP 不走 IGES。）

```bash
em++ -lembind -fwasm-exceptions -msimd128 -mtail-call -O3 \    # --release 用 -O3；--release --size 用 -Oz；非 release 用 -O2
  -sINITIAL_MEMORY=134217728 \
  -sMAXIMUM_MEMORY=4294967296 \
  -sALLOW_MEMORY_GROWTH=1 \
  -sSTACK_SIZE=8388608 \
  -sEXPORT_ES6=1 \
  -sEVAL_CTORS=2 \
  -sWASM_BIGINT \
  -sMODULARIZE=1 \
  -sEXPORT_NAME=createOcctWasm \
  -sEXPORTED_RUNTIME_METHODS='["FS","HEAP32","HEAPF32","HEAPU32","stackSave","stackRestore"]' \
  -sEXPORT_EXCEPTION_HANDLING_HELPERS=1 \
  --no-entry \
  --pre-js=<root>/facade/js/exception_boundary.js \
  --post-js=<root>/facade/js/symbol_dispose.js \
  <build/*.o 依序...> <未排除的 OCCT 静态库...> \
  -o <root>/dist/occt-wasm.js
```

- 非 release 构建另加 `-sSTACK_OVERFLOW_CHECK=2`（调试用）。
- 栈大小：`WASM_STACK_SIZE = 8 * 1024 * 1024`（8 MB；Emscripten 默认 64 KB 会静默覆盖静态数据，见 `build.rs` 注释）。
- **不使用 `-flto`**：facade 对象与预构建 OCCT 静态库都没有 `-flto`；`build.rs` 注释记录了 Emscripten/Binaryen LTO 路径的堆破坏误编译（#293）。注意上游 README 的构建示意仍写着 `-flto`，以实现代码（`xtask/src/build.rs`）为准。

### 5.5 glue 补丁（`patch_glue_for_bundlers()`）

链接后对 `dist/occt-wasm.js` 做一次字符串替换（`ts/scripts/copy-wasm.sh` 会检查该标记）：

- 原：`import("node:module")`
- 改：`import(/* webpackIgnore: true */ "node:module")`

目的：让打包器（webpack 等）不解析 Node 专用分支；浏览器中该分支不执行。

### 5.6 wasm-opt（仅 `--release`，`optimize_wasm()`）

优先用 `$EMSDK/upstream/bin/wasm-opt`（否则 `~/emsdk/upstream/bin/wasm-opt`，再否则 PATH 上的 `wasm-opt`）：

```bash
wasm-opt -O4 --strip-debug --strip-producers --converge --gufa \
  --enable-bulk-memory --enable-sign-ext --enable-nontrapping-float-to-int \
  --enable-mutable-globals --enable-exception-handling --enable-simd --enable-tail-call \
  dist/occt-wasm.wasm -o dist/occt-wasm.wasm
```

### 5.7 TypeScript 包装构建（npm 包 `dist/`）

```bash
cd ts
npm ci
npm run build        # prebuild: bash scripts/copy-wasm.sh（把 ../dist/occt-wasm.{js,wasm} 复制到 ts/dist/ 并检查 bundler 补丁）
                     # build: tsgo（TypeScript 7 native preview，见 ts/package.json）
```

`ts/package.json` 的依赖与 `package-lock.json` 锁定了版本（`dependencies: comlink ^4.4.2`；其余为构建/测试 devDependencies）。npm 包发布前还会运行 `node scripts/package-licenses.mjs --npm` 写入许可证文本与 `SOURCE.txt`。

## 6. 修改 / 补丁记录

| 对象 | 位置 | 内容 | 是否由本项目修改 |
|---|---|---|---|
| OCCT 源码（commit a9620f61…） | `third_party/occt/` 归档 | 与上游 `Open-Cascade-SAS/OCCT` 同一 commit（同一 tree SHA）；occt-wasm 未对 OCCT 源码打源码补丁，只通过 CMake 选项/宏（`-DOCCT_NO_PLUGINS`、`-DIGNORE_NO_ATOMICS=1`、模块裁剪等）配置构建 | **否** |
| RapidJSON 1.1.0 | 构建时下载 | `fetch-rapidjson.sh` 对 `rapidjson/document.h` 的 const-member 赋值补丁（§5.1） | 上游 occt-wasm 的补丁；本项目未改 |
| 生成的 `dist/occt-wasm.js` | 链接产物 | bundler 补丁（§5.5） | 上游 occt-wasm 的步骤；本项目未改 |
| `vendor/occt-wasm/*`（产品内） | 产品仓库 | 与 npm `occt-wasm@5.24.1` 逐字节一致；仅 `NOTICE.md` 为本地来源记录 | 未修改上游文件 |

## 7. 环境变量与不依赖 Rust 的手工步骤

- 环境变量：上游没有必须的特殊环境变量。`cargo xtask` 使用 `EMSDK`（可选，用于定位 `wasm-opt`；不设则在 `~/emsdk/upstream/bin/wasm-opt` 或 PATH 查找）；用 emsdk 时由 `emsdk_env.sh` 设置 `EMSDK`、`EM_CONFIG`、PATH；`Dockerfile` 的 `CCACHE_DIR=/cache/ccache` 只是开发缓存。`CARGO_MANIFEST_DIR` 由 cargo 自动设置。
- 获取 emsdk 5.0.3：Windows 用 `https://storage.googleapis.com/webassembly/emscripten-releases-builds/win/065bfade0ee2c02138b83cb10049d8be95e146b6/wasm-binaries.zip`（646,216,398 B；SHA-256 `87a8ff5afeddfab1b602d6b4bcbd13ea9c8b951da1684740586cae3860aed9e9`；解压得到 `install/emscripten`、`install/bin`、`install/lib`、`install/emscripten_config`，把 `emscripten_config` 的 `NODE_JS` 指向本机 node 即可：`emcc --version` 应显示 5.0.3-git / emscripten-releases hash 如上）；Linux 直接用上游 `emscripten/emsdk:5.0.3` 镜像或 emsdk 安装 5.0.3 即可。
- 若不想安装 Rust：`facade/generated/{kernel.cpp,bindings.cpp}` 已随源码提交，按 §5.2 → §5.3 → §5.4 → §5.5 → §5.6 → §5.7 手工执行等价命令即可（需要 emsdk 5.0.3、CMake、Ninja；`EMSDK` 指向 emsdk 根以便用其自带 `wasm-opt` 与相同的 feature 集）。

## 8. 本仓库的重建验证（任务 360，2026-12-27）

本任务在 Windows 11（16 逻辑核 / 16 GB RAM）上，按本文 §5–§7 的等价手工步骤（不依赖 Rust；使用归档的 `facade/generated/*.cpp`）从对应源码完整重建了一次 WASM 并实测通过：

| 步骤 | 命令 / 结果 | 日志（产品仓库外 `CastingResearch/StepToV2_3_0_License_Compliance_360/logs/`） |
|---|---|---|
| 工具链 | emsdk 5.0.3 Windows 包（`emcc 5.0.3-git 285c424dfa9e83b03cf8490c65ceadb7c45f28eb`；zip 646,216,398 B，SHA-256 `87a8ff5afeddfab1b602d6b4bcbd13ea9c8b951da1684740586cae3860aed9e9`）、CMake 4.5.1、Ninja 1.13.2、Node v24.18.0（`NODE_JS`） | `EMSDK_VERSION.txt` |
| 输入 | OCCT 归档解压（35,453 文件）→ `X:\occt`；occt-wasm 5.24.1 归档 → `X:\ctbuild\ow`；归档 RapidJSON 1.1.0 头文件 + `fetch-rapidjson.sh` 同一 sed 补丁（patched `document.h` SHA-256 `4f6d14015b45491f0279c3897252b3d9e62b74ea1e24e6dc5661560b3c001af6`） | — |
| OCCT 静态库 | `emcmake.bat cmake .. -G Ninja …`（§5.2 全部选项）→ exit 0、0 warning（配置 14.8 s）；`cmake --build . --parallel 8` → **5537/5537 目标，exit 0，0 error，49 个 `.a`**（`lin32\clang\lib`；约 30 分钟） | `occt_configure.log`、`occt_build.log` |
| facade | `em++.bat -std=c++17 -fwasm-exceptions -O3 -msimd128 … -c`：`facade/generated/{bindings,kernel}.cpp`、`facade/src/{kernel,thread_groove}.cpp` → 4 个 .o（gen_bindings.o / gen_kernel.o / kernel.o / thread_groove.o） | `rebuilt_facade_compile.log` |
| 链接 | `em++.bat …`（§5.4 全部参数；49 个 `.a` 排除 19 个，链接 30 个）→ `dist/occt-wasm.js` + `dist/occt-wasm.wasm`；再执行 glue bundler 补丁（`import(/* webpackIgnore: true */ "node:module")`，与官方 glue 中的标记一致） | `rebuilt_wasm_link.log` |
| wasm-opt | `wasm-opt -O4 --strip-debug --strip-producers --converge --gufa …`（§5.6）→ **exit 0**（约 14 分钟；优化前 21,462,336 B → 优化后 21,459,750 B） | `rebuilt_wasm_opt.log`、`rebuilt_wasm_opt_run.log` |
| 重建产物 | `occt-wasm.wasm`：**21,459,750 B**，SHA-256 `2e991f4d278d0b274a1b7aefc314332862fec08b5618b7d957b808ffab76a157`；`occt-wasm.js`：114,083 B（Windows CRLF），LF 归一化后 SHA-256 `ebf29a06da687157608dcaa7afa6b8512cf171f36ab8f43cb920c1bb323e29ea` = npm 包 / 产品内 `occt-wasm.js` **逐字节一致** | — |
| 与 npm 官方产物对比 | 官方 `occt-wasm.wasm` 21,459,831 B `c668d71f…` vs 重建 21,459,750 B `2e991f4d…`（差 81 B / 0.0004%；重建产物内嵌编译路径 `X:/occt` 而非 `/workspace/occt`；其余为优化/链接路径差异）→ **不逐字节相同，功能等价** | — |
| Node 自检 | `node scripts/verify_occt_wasm.mjs <重建 wasm> --step ALR3050S.STEP` → 盒子：1 实体 / 12 三角 / 684 B STL / 包围盒 10×20×30；STEP：solids=1、4270 三角、213,584 B STL（与官方相同） | `rebuilt_verify_node.log` |
| 浏览器端到端 | 候选树 `serve.js`：官方 wasm 22/22；重建 wasm 22/22；重建 glue+wasm 整对替换 22/22（未优化中间产物 `05863a25…` 亦 22/22） | `browser_step310_candidate_rebuilt_final.log`、`..._rebuilt_pair.log`、`..._rebuilt_o3.log` |
| 替换探针 | 重建 wasm：14/14；Worker 会话两次请求响应体均为 21,459,750 B、`2e991f4d…`（== 磁盘替换文件） | `occt_probe_rebuilt.json` |

- 复现脚本（产品仓库外）：`scripts/build_occt_win.bat`（OCCT configure/build）、`scripts/build_occt_wasm_manual.mjs`（facade/link/opt，逐项对应 `xtask/src/build.rs`）、`scripts/make_probe_wasm.mjs`（测试样本）、`scripts/browser_occt_probe.mjs`（浏览器替换探针）。
- 结论：**从本仓库归档的对应源码可重建出功能等价的 OCCT WASM 并在产品中运行**；构建参数说明与上游 `xtask` 一致（差异仅在主机/路径与未用 Rust）。

## 9. 可复现性评估

- **已做到**：精确源码（commit + 归档 + SHA-256）、精确工具链版本（emsdk 5.0.3 / Rust 1.95 / Node 22 CI）、完整构建参数（§5）、补丁记录（§6）、手动步骤（§7）。
- **上游侧不确定项**：
  1. 上游 CI 的构建镜像使用可变标签 `ghcr.io/andymai/occt-wasm-builder:latest`（虽然 CI 会比对 `src`、`adm`、`CMakeLists.txt`，但未按 digest 固定镜像；镜像内编译器/CMake/其它文件理论上有漂移可能）。
  2. GitHub 自动生成的源码 tarball 字节可能随时间变化（重新压缩），上游脚本也因而不固定其 checksum；本仓库已把实际使用的 tarball 归档并记录 SHA-256。
  3. `wasm-opt`/Emscripten 输出不保证逐字节可复现（构建路径、时间戳、链接顺序、Binaryen 版本等会影响字节）；“可复现”按**功能等价 + 固定输入版本**验证，而不是要求字节与 npm 包完全一致。
  4. 本项目未对上游发布流水线做审计（仅核对 npm tarball 完整性与文件字节一致）。

## 10. 许可证（摘要，详见 `THIRD_PARTY_NOTICES.md`）

- OCCT：`LGPL-2.1-only WITH OCCT-exception-1.0`（`LICENSE_LGPL_21.txt`、`OCCT_LGPL_EXCEPTION.txt`）。
- occt-wasm 包装/构建工具：`MIT OR Apache-2.0`（`LICENSE-MIT`、`LICENSE-APACHE`）。
- RapidJSON：MIT（`LICENSE_RAPIDJSON.txt`）。
- Emscripten 生成物（`occt-wasm.js`）：Emscripten 许可证文本见 `vendor/LICENSES/EMSCRIPTEN-LICENSE.txt`。
- CASTING TOOLBOX 自身代码：MIT。**OCCT 等第三方组件不因本项目采用 MIT 而改变许可证。**

## 11. English summary

The optional STEP/STP converter ships `occt-wasm@5.24.1` under `vendor/occt-wasm/` (byte-identical to the npm package). It was built upstream from `occt-wasm` tag `v5.24.1` (commit `12d2e808c2465d3b39cdee1f8f49774cc8c0f0e3`) plus Open CASCADE Technology (OCCT) 8.0 at commit `a9620f61e167ebaef90a15d61d25ebe00a6a8720` (also reachable in `Open-Cascade-SAS/OCCT`, same tree), RapidJSON 1.1.0 (patched by upstream `scripts/fetch-rapidjson.sh`), Emscripten/emsdk 5.0.3, CMake, Ninja and Rust 1.95 (xtask). Corresponding-source archives, SHA-256 sums and step-by-step build parameters are in this document and in `third_party/occt/` and `third_party/occt-wasm/`. To substitute your own build, see [OCCT_WASM_REPLACE.md](OCCT_WASM_REPLACE.md). This is a provenance/build record, not a legal opinion.
