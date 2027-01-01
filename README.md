# War Era 工具

WarEra（https://app.warera.io）的页面辅助脚本，用 Tampermonkey 安装即可。

功能：

- 按当前废料价换算白～红各品质的拆解价（废料区可单独收起）
- 实时市场行情：按买卖一价计算各物品金/PP 收益排行（含整链 PP），告诉你自己做什么最赚钱
- 每场战斗名次对应的奖励；战利品区可手动刷新（冷却 60 秒）
- 在战斗列表卡片底部直接标出该场回合池/战斗池各品质门槛
- 可自由勾选显示/屏蔽任意品质（白～红），设置自动保存
- 填写「我的输出」与安全线后，自动把「门槛明显低于输出且剩余时间短」的场次排最前
- 面板内检测最新版本，支持手动检查/立即更新与自动检查/自动更新

## 安装

1. 浏览器先装好 Tampermonkey（篡改猴）扩展。
2. 点开下面的脚本地址，在打开的页面里点「安装」或「更新」：

   https://raw.githubusercontent.com/linda001208/warera-tools/main/WarEra_ScrapArb.user.js

   国内网络如果打不开上面的地址，用镜像：

   - https://gcore.jsdelivr.net/gh/linda001208/warera-tools@main/WarEra_ScrapArb.user.js
   - https://testingcf.jsdelivr.net/gh/linda001208/warera-tools@main/WarEra_ScrapArb.user.js

3. 打开游戏页面刷新一下，右下角会出现脚本面板。

脚本里已写入自动更新地址，之后有新版本 Tampermonkey 会自动检查更新。

## 浏览器扩展版

也可以下载 zip，在扩展管理页开启开发者模式后加载解压目录，或直接安装：

https://raw.githubusercontent.com/linda001208/warera-tools/main/WarEra_ScrapArb.zip
