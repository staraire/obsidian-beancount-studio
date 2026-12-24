# 快速开始

## 1. 安装

### 从 Obsidian 社区插件安装（推荐）

1. 打开 **设置 → 第三方插件**，如有需要先关闭「安全模式」。
2. 点击 **浏览**，搜索 **Beancount Studio**，然后 **安装** 并 **启用**。

也可以打开[插件页面](https://community.obsidian.md/plugins/beancount-studio)，点击 **Add to Obsidian**。

> 如果暂时搜不到，是因为社区索引每小时同步一次，稍后再试，或先用 BRAT / 手动安装（见 [README](../../README.zh-CN.md#安装与启用)）。

### 其他方式

- **BRAT**：添加仓库 `staraire/obsidian-beancount-studio`。
- **手动**：从最新 [Release](https://github.com/staraire/obsidian-beancount-studio/releases) 下载 `main.js`、`manifest.json`、`styles.css`，放到 `<Vault>/.obsidian/plugins/beancount-studio/`。

需要 Obsidian **1.7.2+**，桌面端和手机端均可使用。

## 2. 运行初始化向导

首次启动会自动弹出；之后可通过命令面板（**运行初始化向导**）或账本切换器旁的 **`+`** 按钮重新打开。

| 选项 | 适用场景 |
| --- | --- |
| **体验一年示例账本** | 只是想先看看效果。在空文件夹生成 12 个月示例交易。 |
| **创建空白标准账本** | 从零开始。生成 `main.bean`、拆分的 `accounts/*.bean` 和导入规则模板，可选按月 / 按年 / 单文件。 |
| **连接已有账本** | 库里已有 Beancount 文件。自动扫描 `main.bean` 并接入，**不会修改**已有数据。 |

> 账本必须放在 **Obsidian 库内**。

## 3. 打开看板

- 点击侧边栏图标，或在命令面板（`Ctrl/Cmd + P`）运行 **打开 Beancount Studio 看板**。
- 顶部的账本切换器可切换账本。

## 4. 记第一笔账

运行 **快速记一笔**，选择日期、商家/备注、账户和金额后保存。它会按「快速记账写入路径模板」写入对应的 `.bean` 文件，写错了可点 **撤销**。

## 下一步

- [了解账本结构](./ledger-structure.md)
- [导入微信 / 支付宝 / 银行账单](./csv-import.md)
- [核对账户余额](./reconciliation.md)
