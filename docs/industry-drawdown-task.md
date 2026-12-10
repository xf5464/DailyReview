# 行业回撤任务内容（随功能合并后应用）

保持现有自动化「A股行业深度回撤日报」的启用状态、Asia/Shanghai时区和开市日18:00日程，只替换任务内容。当前原任务不受此草案影响。

以下正文为拟应用的完整任务提示词：

---

检查本次北京时间日期是否为A股正式开市日：使用富途MCP quote_trading_days查询SH/SZ日历；休市日不更新或发送。

在GitHub仓库xf5464/DailyReview的main分支读取scripts/data/industry-drawdown-universe.json和scripts/data/industry-drawdown.json，取得快照当前blob SHA。固定使用文件记录的131个指数，不调用quote_user_security或quote_user_security_group、不扫描自选分组、不跟随分组增删，不以ETF、申万或东方财富同名板块替代。如果仓库功能文件尚不存在，继续按现有固定名单在本对话报告，明确网页同步尚未上线，不创建其他文件。

沿用富途同一未复权指数序列。对每个已有完整reference的指数，使用quote_history_kline（autype=0、ktype=2、num最多370），从reference.coverageEnd后的下一自然日到本次交易日D请求增量日线；检查分页has_more，超过370条时向前翻页，必须覆盖整个增量区间。可以包含上次覆盖日重叠核验，不反复请求多年全量历史。逐个核实symbol身份、日期、close、high及本交易日正式收盘。对尚无完整reference的指数，可用ktype=5年线自最早可得历史取全部high，确认分页结束并记录coverageStart、coverageEnd、complete=true及yearlyHighs证据，再用日线核实当日正式收盘与high；年线YYYY0101不能当作精确高点日期。完整历史无法核实则不构造reference。

每分钟最多50次行情请求，分批运行，遵守rate_limited返回的等待时间；history_quota_exceeded时记录并跳过本轮反复重试，不声称无符合项目。实时快照和cur_kline在此账户只有延时权限时会失败，不反复尝试。只接受同一富途指数身份且口径一致的来源补齐。

快照保持schemaVersion=1、source=futu、universeAsOf及固定131行代码/中文名不变，asOf设为本次交易日D。成功行的observation为{date:D,close:原精度收盘,high:当日最高}；reference在完整覆盖的基础上合并新增日线high的最大值（不能下降），同步coverageEnd至D、更新对应yearlyHighs年份最大值，保留最初coverageStart、complete和来源证据。高点新增且精确日期已核实时记录date；不能核实则保留null。成功行error=null。未成功行保留旧observation/reference及真实日期，只更新error（history_quota_exceeded、permission_denied、rate_limited或明确失败原因），不把旧值改成D。来源全面失效仍记录本次asOf和失败状态，让网页不把旧数据冒充当期。

原精度计算回撤=(1-C/H)*100%，仅本期核实且完整高点覆盖至D的行参与筛选，严格超过50%入选（等于50%排除），按回撤从大到小排列；不因昨天发过而略过仍符合的指数。同一交易日同样内容避免重复提交和通知。在本对话用手机竖屏可读的窄表展示名称、代码、收盘整数、高点整数及回撤两位小数，注明交易日期、固定名单总数、核实数、符合数和未核实数；无符合项也说明覆盖范围和缺失名单，不提供买卖建议。

只更新main分支scripts/data/industry-drawdown.json。提交前按scripts/industry-drawdown.js的validateSnapshot校验固定名单、正值、日期、高点覆盖和年线证据；若可用执行环境则运行node scripts/industry-drawdown.js检查输出。用GitHub fetch_file获得的当前blob SHA调用update_file；SHA冲突先重新读取并合并，不覆盖更新的日期，不强制更新。不要改脚本、工作流、其他指标、名单或任何密钥。提交触发现有Deploy Daily Review工作流。按返回commit SHA核对对应push运行和deploy job；成功前只说“已提交，发布中”，不能把提交成功当作网页已更新。部分失败仍发布明确缺失状态；部署失败如实报告，不盲目重复提交或通知。不要额外创建日程，不发送企业微信或其他渠道。
