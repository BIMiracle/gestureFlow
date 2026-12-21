# GestureFlow

一个功能强大的Chrome浏览器鼠标手势扩展，让您通过简单的鼠标手势快速执行常用浏览器操作。

## 功能特点

- **直观的手势控制**：通过鼠标右键拖动执行各种浏览器操作
- **可视化反馈**：拖动时显示蓝色轨迹线条，匹配手势时显示对应操作名称
- **丰富的预设手势**：
  - 向上：滚动到当前区域顶部
  - 向下：滚动到当前区域底部
  - 向下然后向右：关闭当前标签页
  - 向左：后退
  - 向右：前进
  - 更多手势等待您的探索...
- **完全可定制**：
  - 自定义轨迹颜色和粗细
  - 自定义每个手势对应的操作
  - 按网站禁用鼠标右键手势，保留该网站的原生右键操作

## 支持的操作

- 导航控制：后退、前进
- 滚动控制：向上滚动、向下滚动、到顶部、到底部
- 标签页管理：新建标签页、关闭当前标签、切换到左/右标签页、重新打开关闭的标签页
- 页面操作：刷新、强制刷新
- 搜索功能：搜索选中文本、在后台标签中搜索文本

## 安装指南

### 开发模式安装

1. 下载或克隆此仓库到本地
2. 打开Chrome浏览器，进入扩展程序页面 (chrome://extensions/)
3. 开启右上角的「开发者模式」
4. 点击「加载已解压的扩展程序」
5. 选择本仓库的文件夹

### 多台电脑使用与 Gmail 授权

开发模式也可以使用 Gmail 授权，无需先上架 Chrome 应用商店。各台电脑应使用相同的 `manifest.json`，其中顶层 `key` 公钥用于固定扩展 ID，`oauth2.client_id` 用于标识与这个扩展 ID 对应的 Google OAuth 客户端。

本项目的固定扩展 ID 为：

```text
aahlebnfhkhffoimlggaikajkafdhddo
```

请保留仓库中的 `key`，各台电脑不要重新生成。它是可以随代码分发的公钥，不是访问令牌或客户端密钥。仅适用于加载已解压的扩展程序；以后若上架应用商店，应使用商店分配的公钥与 ID，并同步调整 OAuth 配置。

#### 从旧开发版迁移

原先没有 `key` 的开发版按本地目录生成 ID。本次固定 ID 会替换原先的 `ckmmdiihaflfefakhjcliipldladejep`，原 ID 下的本地数据不会自动迁移。

1. 在重新加载扩展前，打开旧版新标签页的设置，在“备份与恢复”中点击“导出备份数据”，保存好 JSON 文件。
2. 使用包含固定 `key` 的这份代码加载扩展，在 `chrome://extensions/` 核对显示的 ID 与上方一致。
3. 在新版设置中选择“导入备份数据”，恢复网站与新标签页设置。鼠标手势选项等备份文件未覆盖的设置需另外记录并恢复。
4. 如扩展管理页同时显示两个 GestureFlow，先停用旧版，确认新版配置和功能正常后再自行处理旧版。

#### 配置 Google OAuth 客户端

1. 在 [Google Cloud 客户端页面](https://console.cloud.google.com/auth/clients) 中选择用于 Gmail 授权的项目。
2. 创建“Chrome 扩展程序”类型的 OAuth 客户端，将“内容 ID / Item ID”填写为上方固定扩展 ID。插件的 Gmail 未读提醒不需要勾选“Use this client for an AI-powered agent”。
3. 把生成的客户端 ID 写入 `manifest.json` 的 `oauth2.client_id`，保留现有 `gmail.readonly` scope。客户端 ID 与 32 位扩展 ID 是两个不同的值。
4. 确保同一项目已启用 Gmail API；如 OAuth 应用处于测试状态，在“目标对象 / Audience”的测试用户中加入实际授权使用的 Google 账号。同一个账号在多台电脑上使用只需加入一次。
5. 重新加载扩展，打开新标签页，在设置中关闭再开启“Gmail邮箱未读提醒”，按提示完成授权。

仓库中的 `oauth2.client_id` 已配置为 Google Cloud 项目 `gen-lang-client-0774791262`（icon）下的“GestureFlow 多电脑”客户端，绑定上方固定扩展 ID。各台电脑可以直接使用这份配置；如果以后更换 Google Cloud 项目，再按以上步骤创建和替换客户端 ID。

#### 在其他电脑安装

1. 复制或拉取同一份代码，保留相同的 `key` 和已配置好的 `oauth2.client_id`。项目可以放在不同目录。
2. 按开发模式安装步骤加载扩展，核对固定 ID。
3. 按需导入备份文件，并在每台电脑上单独开启 Gmail 未读提醒、完成 Google 授权。

固定 ID 不会自动同步插件数据或授权令牌。新标签页配置可通过“备份与恢复”中的导出、导入或 GitHub 同步功能传递；各台电脑的 Google 授权由各自浏览器管理。

参考：[Chrome 扩展固定 ID](https://developer.chrome.com/docs/extensions/reference/manifest/key)、[Chrome 扩展 Google OAuth 配置](https://developer.chrome.com/docs/extensions/how-to/integrate/oauth)、[Google OAuth 测试用户配置](https://developers.google.com/workspace/guides/configure-oauth-consent)。

## 使用方法

1. 在任意网页上按住鼠标右键并拖动，形成手势
2. 释放鼠标右键执行对应操作
3. 通过扩展选项页面自定义手势设置

滚动手势会从松开右键时鼠标所在的元素向上查找，优先操作最近的纵向可滚动容器（例如弹窗、列表或侧栏）。当前容器到达顶部或底部后不会继续滚动背景页面；没有局部滚动容器时，才操作整个页面。纵向滚动会保留原有的横向滚动位置。

## 自定义设置

1. 右键点击扩展图标，选择「选项」
2. 在设置页面中，您可以：
   - 更改轨迹颜色和粗细
   - 为每个手势动作分配不同的功能
   - 在“禁用手势的网站”中填写不需要手势的网站，每行一个

### 按网站禁用右键手势（1.1.0）

在扩展选项的“禁用手势的网站”中填写域名或完整网址，然后点击“保存设置”：

```text
example.com
https://app.example.org/editor
localhost:3000
```

- `example.com` 会匹配该域名及其子域名（例如 `www.example.com`），不会匹配 `notexample.com` 或 `example.com.evil.test`。
- 完整网址会自动转换为域名；路径、协议和端口不区分。IP 地址只匹配自身。
- 被禁用的网站及其中的跨域 iframe 不会触发手势、绘制轨迹或被扩展拦截右键菜单。
- 删除对应行并保存即可重新启用，留空表示所有网站继续启用手势。保存后对运行新版内容脚本的网页立即生效。
- 名单随手势设置保存在 Chrome 同步存储中；使用同一 Chrome 账号且启用同步时，可在多台电脑之间同步。

从旧版升级时，将新版文件覆盖到原扩展目录，在 `chrome://extensions/` 点击“重新加载”，并刷新已打开的网页。此版本保留原有手势设置，固定扩展 ID 与 Gmail OAuth 配置不变。

开发验证可运行 `node --test tests/*.test.cjs`。

## 许可证

GestureFlow 的原创代码与文档采用 [MITNC-1.0](LICENSE)。第三方素材沿用各自的许可。
