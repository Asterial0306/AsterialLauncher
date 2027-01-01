<p align="center">
  <img src="packages/assets/branding/asterial/asterial-icon-256.png" alt="AsterialLauncher 图标" width="128" />
</p>

<h1 align="center">AsterialLauncher</h1>

<p align="center">新一代、拥有多功能和高自定义的 Minecraft 启动器！</p>

## 简介

AsterialLauncher 是一个基于 Modrinth App 代码深度定制与精简的 Minecraft 桌面启动器，聚焦于干净、轻量和本地化的启动体验。

当前版本移除了 Modrinth 账号、好友、托管服务器、共享实例、广告、遥测与错误上报等非核心功能，保留微软与离线账户登录、实例管理、内容浏览与安装、皮肤管理、公告与更新中心以及本地游戏设置同步等核心能力。

## 主要功能

- **微软账户登录**：支持 Microsoft 账户登录、多账户管理与游戏档案切换
- **离线账户登录**：使用自定义玩家名创建本地离线账户，适用于单人游戏与未开启正版验证的服务器
- **实例管理**：创建、分组、隐藏、快速切换与整理 Minecraft 实例
- **内容浏览与安装**：探索并安装整合包、模组、资源包、数据包与光影
- **整合包支持**：导入和导出 `.mrpack` 整合包
- **皮肤管理**：选择默认皮肤、添加自定义皮肤并实时预览角色模型；离线账户的皮肤会在游戏内生效
- **公告与更新中心**：在启动器内查看版本更新日志与公告，支持应用内下载安装包并校验完整性
- **本地设置同步**：在实例之间同步游戏选项与本地配置
- **启动管理**：管理 Java 版本、内存分配、游戏窗口与启动 Hook
- **界面自定义**：深色 / 浅色 / OLED 主题、强调色与多语言界面
- **沙盒隔离（Beta）**：为实例运行提供可选的沙盒环境

## 项目结构

| 目录                | 说明                               |
| ------------------- | ---------------------------------- |
| `apps/app`          | Tauri 桌面应用入口与 Rust 命令层   |
| `apps/app-frontend` | 基于 Vue 3 的启动器前端界面        |
| `packages/app-lib`  | 启动器核心逻辑、实例安装与状态管理 |
| `packages/ui`       | 通用 UI 组件库                     |
| `packages/assets`   | 图标、字体等公共资源               |

## 构建与运行

### 环境要求

- Node.js `24.15.0` 或更高版本（见 `.nvmrc`）
- pnpm `12.11.2` 或更高版本（见 `package.json`）
- Rust `1.95.0`（见 `rust-toolchain.toml`）
- JDK 17（构建沙盒组件所需）

### 开发模式

```bash
pnpm install
pnpm app:dev
```

### 构建应用

```bash
pnpm app:build
```

### 仅构建前端与 Rust 应用

```bash
pnpm --dir apps/app-frontend build
cargo build -p theseus_gui --release
```

## 许可证与来源声明

AsterialLauncher 基于 Modrinth 开源项目修改而来，遵循各包各自的许可证（`apps/app` 为 GPL-3.0-only）。原始版权归其各自作者所有，许可证与复制限制请参阅各包内的 `LICENSE` 及根目录的 [COPYING.md](COPYING.md)。

AsterialLauncher 是独立的社区定制项目，与 Rinth, Inc. / Modrinth 官方没有关联。使用本项目代码或资源时，请遵守原始许可证及品牌使用限制。
