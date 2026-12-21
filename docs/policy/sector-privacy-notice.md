# VATPRC vatSys 扇区包隐私政策

[English](#vatprc-vatsys-sector-privacy-policy)

## 适用范围

本政策适用于 VATPRC 发布的官方 vatSys 扇区包。VATPRC 承诺并有义务按照本政策开展其负责的个人信息处理活动。

您下载扇区包并加载其中全部或部分内容，即表示接受本政策。法律要求另行取得同意的，VATPRC 会在相关处理开始前征得您的同意。

随包插件可能处理同一会话中飞行员和其他管制员的个人信息，无论这些人是否安装了扇区包。

## 下载

为提供下载，下载页面和文件分发服务会收到您的来源 IP 地址和下载请求。若通过需要登录的官方启动器下载，验证身份和下载权限时可能用到您的 VATSIM 会员编号（CID）、姓名和登录令牌。

## 插件如何处理数据

- **VATPRC Plugin — 航路、气象与席位查询。** 插件通过 `uniapi.vatprc.net` 按离场机场自动订阅航路校验结果，手动重检时发送飞行呼号，打开相应 CPDLC 登录窗口时发送席位呼号以查询站点配置。默认开启的 WX List 会定期向该服务发送机场代码以查询气象，也可通过当前网络查询在线 ATIS；部分气象查询由 vatSys 发出。通信面板和相关移交提醒会从 VATSIM 获取呼号和无线电频率，打开 DCL 设置时也可从 GitHub 获取适用的机场清单。这些服务会收到请求的来源 IP 地址。
- **VATPRC Plugin — 联网管制。** 插件通过 vatSys 当前连接的管制网络传递飞行计划更新、文字通信和席位协调；在符合条件时可自动更新机位或放行状态。联网语音通过 Audio for VATSIM（AFV）处理，无需先开启本机录音。与 AFV 联网且符合条件时，插件会自动监听 121.500 MHz。发布 D-ATIS 后，其他网络用户可取得通播文字；启用语音时，合成音频及广播参数会发给 AFV，天气变化可触发自动重发。放行或催改文字可能通过频率发送，监听者也可能看到；催改链接含飞行呼号，打开时 VATPRC 网站可收到该呼号及访问者的来源 IP 地址。交接 DCL 时，相关席位可收到飞行呼号、原始请求、备注、时间和处理状态，也可能代为转发报文。
- **VATPRC Plugin — Hoppie 数据链。** Hoppie 会收到登录码、站点或飞行呼号、报文类型和内容，以及连接来源 IP 地址。DCL 设置窗口可能随席位 SignOn 自动打开；有机场列表且已填入登录码时（含刚输入或自动填入），插件无需等您点击「连接」即可发送登录码和机场代码以查询站点状态。建立 DCL／CPDLC 连接后，插件会定期查询新报文，并可自动应答部分请求。**Hoppie 的报文日志公开可见，报文中的个人信息也可能被他人看到。**
- **VATPRC Plugin — 本机显示、设置、日志与录制。** 通信面板可显示 vatSys 提供的飞行员姓名、呼号和频率，并在内存中保留近期发话的呼号、时间和频率。vatSys 用户设置可保存所选服务器地址，本机运行日志可能包含呼号及报文相关的诊断信息。开始录制后，插件可保存时间、航迹和模拟位置、飞行计划及备注、管制呼号及频率、ATIS、私信和频率文字。另行开启录音时，还会保存收发语音。复制 D-ATIS 通播预览时，插件会将其写入系统剪贴板。
- **VATPRC Plugin — 训练房间。** 房主的设备会接受未加密的连接。视设置而定，其他能访问该设备的客户端也可尝试连接。房主可看到连接的来源 IP，并收到训练呼号、房间码和席位状态；参与者可收到其他训练席位的信息、模拟航情、计划和协调状态。加入房间时使用训练身份，不会向房主发送原有的 VATSIM 登录凭据。
- **LiveArea — 活动空域与航行通告（NOTAM）。** LiveArea 会定期向 VATPRC 的官方服务 `wx.rudicloud.com` 查询活动空域，也可查询指定机场的 NOTAM。该服务由分部负责人 Rudi Zhang（VATPRC1）维护。请求可包含机场代码。为防止服务被滥用，请求头可包含插件版本、从 vatSys 获取的 VATSIM 会员编号（CID）及所连 FSD 服务器地址。即使未连接 VATSIM 官方 FSD 服务器，也可能发送这些请求头信息。该服务可看到来源 IP 地址、请求时间和所请求的资源。LiveArea 还会向 `files.vatprc.net` 和 `api.vatsim.net` 发送请求，两者也会收到请求的来源 IP 地址。
- **Remote VSCS 与 vatSysExternalWindows — 远程通信面板与外接窗口。** Remote VSCS 加载时启动浏览器接口，并可向能访问接口的设备提供呼号、频率、频率文字和通信状态。vatSysExternalWindows 的外接窗口接口可向连通设备提供航迹和标牌数据。两个接口也可接收操作指令。

## 扇区包相关数据保存多久

- **VATPRC 航班资料：** VATPRC 保存从 VATSIM 获取的飞行计划和实时飞行数据，涵盖在中国内地或蒙古起降或飞越上述地区的航班，无论飞行员是否访问过 VATPRC 服务。保存期为 90 天，自飞行计划提交日和航班结束日中较晚的一天起算。
- **VATPRC 网站访问与账号资料：** 为维持服务可用并保护账号，VATPRC 可记录来源 IP、浏览器标识、语言和界面偏好，以及使用相关服务时涉及的 Discord 用户标识。一般网站访问记录自访问之日起保存 90 天。VATPRC 账号资料可用于登录下载时核验身份和下载权限。账号记录没有固定保存期限；按现行流程，向 VATSIM 提出数据删除请求后，账号记录保留 90 天。您也可以直接向 VATPRC 提出删除请求。


- **LiveArea 请求日志：** `wx.rudicloud.com` 的请求日志可记录请求时间、用户 CID、所访问服务器的 IP 地址、用户 IP 地址及访问内容。这些请求日志保存 10 天。
- **Hoppie：** 根据 [Hoppie 的隐私说明](https://www.hoppie.nl/acars/system/register.html)，报文在其队列和公开日志中保留约 24 小时，账户连续 120 天未使用后删除。他人可能保留报文副本。成功连接后，插件会尝试把登录码保存在当前 Windows 用户的受保护设置中，供 DCL／CPDLC 再次使用；该本机设置不适用 Hoppie 的保存期限。
- **本机会话录制：** 录制及配套音频保存在 `Documents/vatSys Files/Recordings`，不会由插件自动上传或定期删除。回放压缩录制时，插件会生成本机临时文件，并在正常关闭该文件时删除。

**存储与处理地点。** VATPRC 的服务可能在新加坡、日本、奥地利、中国内地、香港、美国或蒙古存储或处理数据，具体地点因服务而异。

## 免责声明：vatSys 与第三方插件

扇区包包含 VATPRC 开发的插件和第三方插件，随包组件见下载页清单。vatSys 由其开发者独立维护。vatSys 开发者、第三方插件开发者及其他第三方服务提供方自行负责的数据处理，不适用本政策。无论第三方插件是随包提供还是另行安装，本政策均不对第三方的数据处理作出保证。

通过 vatSys 或任何插件使用 VATSIM 或 VATPRC 的服务时，相应服务的隐私政策仍然适用。

vatSys 启动时会联网检查软件更新；关联 Navigraph 账号后，还会检查导航数据更新。相关设置见 [vatSys 官方文档](https://virtualairtrafficsystem.com/docs/settings/)。VATSIM 和 Navigraph 各自的数据处理方式见 [VATSIM 隐私政策](https://vatsim.net/docs/policy/privacy-policy/)和 [Navigraph 隐私政策](https://navigraph.com/legal/privacy-policy/)。

vatSys 会尝试加载当前扇区配置的 `Plugins` 目录中的插件。部分插件加载后即可在本机写入日志、向外部服务发送数据或允许其他设备访问。未在本政策中单独列出的插件也可能处理数据。

## 您的选择与权利

### 使用选择

- **避免向 LiveArea 服务发送个人信息。** 如果您不希望 `wx.rudicloud.com` 收到您的连接来源 IP 地址、VATSIM 会员编号（CID）、所连 FSD 服务器地址等信息，可以卸载 LiveArea。卸载后将无法使用该插件提供的活动空域和航行通告功能，服务端已保存的日志也不会因卸载而删除。仅关闭插件窗口或断开 VATSIM 连接，不一定能停止请求。
- **限制其他设备访问 vatSys。** 如果不需要远程访问，可以卸载 Remote VSCS、vatSysExternalWindows 等远程访问插件。如果仍需要这些功能，可以通过防火墙只允许受信任的设备连接。即使未打开浏览器页面或外接窗口，插件也可能在后台接受连接。
- **停止 WX List 的定期气象查询。** 可以在 Tools 菜单中关闭 WX List。
- **解除 Navigraph 账号关联。** 如果不再希望 vatSys 使用您关联的 Navigraph 账号获取导航数据更新，可以在 vatSys 设置中解除关联。
- **停止 Hoppie 查询或报文收发。** 关闭 DCL 设置窗口后，该窗口不再发起新的机场站点查询，但 Hoppie 仍可能收到或处理关闭前发出的请求。关闭窗口不会结束已建立的 DCL／CPDLC 会话。要停止会话中的查询和报文收发，可以断开相应连接。
- **删除本机保存的 Hoppie 登录码。** 断开连接不会删除登录码。您可以退出 vatSys，并在备份本机用户设置后，从 `VATPRC.Hoppie` 设置组中删除 `EncryptedLogonCode` 这一项，无需删除整个设置文件。
- **停止录制或删除本机录制文件。** 可通过「STOP RECORD」停止会话录制；仅关闭窗口不会停止录制。录制文件和配套音频可手动删除。公开分享录制可能暴露他人的通信内容。
- **限制训练房间的访问。** 如需主持训练房间，可以选择可信网络，并只与预期参与者分享房间码。
- **避免运行不需要的插件或分享不必要的个人信息。** 更新扇区包后，可以检查当前配置是否仍有旧插件；自行安装插件前，也可查阅开发者提供的隐私说明。提交日志或截图时，可先移除其中的登录凭据、私信及其他不必要的个人信息。

### 隐私请求

无论是否安装扇区包，您都可以通过 [feedback@vatprc.net](mailto:feedback@vatprc.net) 或 VATPRC4 的邮箱 [weiqi.yu@vatprc.net](mailto:weiqi.yu@vatprc.net) 咨询本政策、会话数据或其他隐私问题。您也可通过上述邮箱，就 VATPRC 依本政策处理的个人信息提出权利请求。

根据适用法律，您可以请求查阅、复制、更正、删除或转移个人信息，要求限制处理、对处理提出异议、撤回同意，或向有管辖权的监管机构投诉。撤回同意不影响撤回前基于同意进行的处理。

若请求仅涉及由 VATSIM 自行处理的账号数据，可通过 [VATSIM Membership Support](https://support.vatsim.net/open.php?topicId=2) 提出。

# VATPRC vatSys sector Privacy Policy

## Scope

This Policy applies to the official vatSys sector published by VATPRC. VATPRC undertakes and is obliged to carry out the personal data processing activities for which it is responsible in accordance with this Policy.

By downloading the sector and loading all or part of its contents, you accept this Policy. Where the law requires separate consent, VATPRC will obtain your consent before the relevant processing begins.

Plugins included in the package may process personal data relating to pilots and other controllers in the same session, regardless of whether those individuals have installed the sector.

## Downloads

To provide downloads, the download page and file distribution services receive your source IP address and download requests. If you download the package through an official launcher that requires authentication, your VATSIM membership ID (CID), name and login token may be used to verify your identity and download permissions.

## How Plugins Process Data

- **VATPRC Plugin — Route, weather and controller position lookups.** The plugin automatically subscribes to route validation results by departure airport via `uniapi.vatprc.net`. When a manual recheck is requested, it sends the flight callsign. When the relevant CPDLC logon window is opened, it sends the controller position callsign to retrieve the station configuration. The WX List, which is enabled by default, periodically sends airport codes to this service to retrieve weather information and may also retrieve online ATIS information from the currently connected network. Some weather requests are made by vatSys itself. The communications panel and associated handover reminders retrieve callsigns and radio frequencies from VATSIM. When DCL settings are opened, the plugin may also retrieve a list of applicable airports from GitHub. These services receive the source IP address of the requests.
- **VATPRC Plugin — Networked air traffic control.** The plugin exchanges flight plan updates, text communications and controller coordination information through the ATC network to which vatSys is currently connected. Where the relevant conditions are met, it may automatically update aircraft stand or clearance status. Network voice communications are handled through Audio for VATSIM (AFV), without requiring local audio recording to be enabled first. When connected to AFV and the relevant conditions are met, the plugin automatically monitors 121.500 MHz. Once a D-ATIS is published, other network users may retrieve the broadcast text. When voice is enabled, synthesized audio and broadcast parameters are sent to AFV, and changes in weather may trigger automatic rebroadcasts. Clearance messages or requests to amend a flight plan may be sent over a frequency and may also be visible to others monitoring that frequency. Flight plan amendment links contain the flight callsign; when such a link is opened, the VATPRC website may receive the callsign and the visitor's source IP address. During a DCL handover, the relevant controller positions may receive the flight callsign, original request, remarks, timestamps and processing status, and may also relay messages on behalf of others.
- **VATPRC Plugin — Hoppie data link.** Hoppie receives the logon code, station or flight callsign, message type and content, and the source IP address of the connection. The DCL settings window may open automatically upon controller position SignOn. If an airport list is available and a logon code has been entered (including a newly entered or automatically populated code), the plugin may send the logon code and airport codes to retrieve station status without waiting for you to click “Connect”. Once a DCL/CPDLC connection is established, the plugin periodically checks for new messages and may automatically respond to certain requests. **Hoppie's message logs are publicly accessible, and personal data contained in messages may also be visible to others.**
- **VATPRC Plugin — Local display, settings, logging and recording.** The communications panel may display pilot names, callsigns and frequencies supplied by vatSys, and retain recent transmitting callsigns, timestamps and frequencies in memory. The selected server address may be stored in vatSys user settings, and local runtime logs may contain callsigns and message-related diagnostic information. Once session recording is started, the plugin may save timestamps, tracks and simulated positions, flight plans and remarks, controller callsigns and frequencies, ATIS information, private messages and frequency text communications. If audio recording is enabled separately, transmitted and received voice communications are also saved. When a D-ATIS broadcast preview is copied, the plugin writes it to the system clipboard.
- **VATPRC Plugin — Training rooms.** The host's device accepts unencrypted connections. Depending on the settings, other clients capable of reaching that device may also attempt to connect. The host can see the source IP addresses of connections and receives training callsigns, room codes and controller position status. Participants may receive information about other training positions, simulated traffic, flight plans and coordination status. A training identity is used when joining a room; existing VATSIM login credentials are not sent to the host.
- **LiveArea — Active airspace and Notices to Airmen (NOTAMs).** LiveArea periodically queries VATPRC's official service, `wx.rudicloud.com`, for active airspace and may also retrieve NOTAMs for specified airports. This service is maintained by Division Director Rudi Zhang (VATPRC1). Requests may include airport codes. To prevent abuse of the service, request headers may contain the plugin version, the VATSIM membership ID (CID) obtained from vatSys and the address of the connected FSD server. These headers may be sent even when the user is not connected to an official VATSIM FSD server. The service can see the source IP address, request time and requested resource. LiveArea also sends requests to `files.vatprc.net` and `api.vatsim.net`, both of which receive the source IP address of the requests.
- **Remote VSCS and vatSysExternalWindows — Remote communications panel and external windows.** Remote VSCS starts a browser-accessible interface when loaded and may provide callsigns, frequencies, frequency text communications and communications status to devices capable of accessing it. The external window interface of vatSysExternalWindows may provide track and data block information to connected devices. Both interfaces may also receive operational commands.

## Retention of sector-Related Data

- **VATPRC flight data:** VATPRC retains flight plans and real-time flight data obtained from VATSIM for flights departing from, arriving in or overflying mainland China or Mongolia, regardless of whether the pilot has accessed VATPRC services. The retention period is 90 days, starting from the later of the date the flight plan was filed and the date the flight ended.
- **VATPRC website access and account data:** To maintain service availability and protect accounts, VATPRC may record source IP addresses, browser identifiers, language and interface preferences, and Discord user identifiers associated with the use of relevant services. General website access records are retained for 90 days from the date of access. VATPRC account data may be used to verify identity and download permissions when logging in to download files. There is no fixed retention period for account records. Under the current procedure, account records are retained for 90 days after a data deletion request is submitted to VATSIM. You may also submit a deletion request directly to VATPRC.
- **LiveArea request logs:** Request logs for `wx.rudicloud.com` may record request times, users' CIDs, the IP addresses of accessed servers, users' IP addresses and the content accessed. These request logs are retained for 10 days.
- **Hoppie:** According to [Hoppie's privacy information](https://www.hoppie.nl/acars/system/register.html), messages are retained in its queue and public logs for approximately 24 hours, and accounts are deleted after 120 consecutive days of inactivity. Other individuals may retain copies of messages. After a successful connection, the plugin attempts to store the logon code in protected settings associated with the current Windows user for subsequent use with DCL/CPDLC. These local settings are not subject to Hoppie's retention periods.
- **Local session recordings:** Recordings and associated audio files are stored in `Documents/vatSys Files/Recordings`. The plugin does not automatically upload or periodically delete them. When playing back a compressed recording, the plugin generates a local temporary file and deletes it when the file is closed normally.

**Storage and processing locations.** VATPRC services may store or process data in Singapore, Japan, Austria, mainland China, Hong Kong, the United States or Mongolia. The specific locations vary by service.

## Disclaimer: vatSys and Third-Party Plugins

The sector includes plugins developed by VATPRC as well as third-party plugins. A list of included components is available on the download page. vatSys is independently maintained by its developer. Data processing for which the vatSys developer, third-party plugin developers or other third-party service providers are independently responsible is not covered by this Policy. This Policy provides no guarantees regarding third-party data processing, regardless of whether the third-party plugin is included in the package or installed separately.

When VATSIM or VATPRC services are accessed through vatSys or any plugin, the privacy policies of the respective services remain applicable.

vatSys connects to the internet on startup to check for software updates. If a Navigraph account is linked, it also checks for navigation data updates. Relevant settings are described in the [official vatSys documentation](https://virtualairtrafficsystem.com/docs/settings/). For information about how VATSIM and Navigraph process data, please refer to the [VATSIM Privacy Policy](https://vatsim.net/docs/policy/privacy-policy/) and the [Navigraph Privacy Policy](https://navigraph.com/legal/privacy-policy/), respectively.

vatSys attempts to load plugins from the `Plugins` directory of the current sector configuration. Some plugins may write local logs, send data to external services or allow access by other devices as soon as they are loaded. Plugins not individually listed in this Policy may also process data.

## Your Choices and Rights

### Usage Choices

- **Avoid sending personal data to the LiveArea service.** If you do not wish `wx.rudicloud.com` to receive information such as your connection's source IP address, VATSIM membership ID (CID) or the address of the connected FSD server, you may uninstall LiveArea. After uninstalling the plugin, its active airspace and NOTAM functions will no longer be available. Uninstalling the plugin does not delete logs already retained on the server. Simply closing the plugin window or disconnecting from VATSIM may not stop requests.
- **Restrict access to vatSys by other devices.** If remote access is not required, you may uninstall remote access plugins such as Remote VSCS and vatSysExternalWindows. If you still require these functions, you may configure your firewall to permit connections only from trusted devices. Plugins may accept connections in the background even when the browser page or external window is not open.
- **Stop periodic weather requests from WX List.** WX List may be disabled in the Tools menu.
- **Unlink your Navigraph account.** If you no longer want vatSys to use your linked Navigraph account to obtain navigation data updates, you may unlink the account in vatSys settings.
- **Stop Hoppie queries or message exchanges.** Closing the DCL settings window stops that window from initiating new airport station queries. However, Hoppie may still receive or process requests sent before the window was closed. Closing the window does not terminate an established DCL/CPDLC session. To stop queries and message exchanges during a session, disconnect the relevant connection.
- **Delete a locally stored Hoppie logon code.** Disconnecting does not delete the logon code. You may exit vatSys, back up your local user settings and remove the `EncryptedLogonCode` entry from the `VATPRC.Hoppie` settings group without deleting the entire settings file.
- **Stop recording or delete local recording files.** Session recording may be stopped using “STOP RECORD”. Simply closing the window does not stop recording. Recording files and associated audio may be deleted manually. Sharing recordings publicly may disclose other individuals' communications.
- **Restrict access to training rooms.** When hosting a training room, you may use a trusted network and share the room code only with intended participants.
- **Avoid running unnecessary plugins or sharing unnecessary personal data.** After updating the sector, you may check whether older plugins remain in your current configuration. Before installing plugins independently, you may also review the privacy information provided by their developers. Before submitting logs or screenshots, you may remove login credentials, private messages and other unnecessary personal data.

### Privacy Requests

Regardless of whether you have installed the sector, you may contact [feedback@vatprc.net](mailto:feedback@vatprc.net) or VATPRC4 at [weiqi.yu@vatprc.net](mailto:weiqi.yu@vatprc.net) with questions about this Policy, session data or other privacy matters. You may also use these email addresses to exercise your rights regarding personal data processed by VATPRC under this Policy.

Subject to applicable law, you may request access to, a copy of, rectification, erasure or portability of your personal data, request restriction of processing, object to processing, withdraw consent or lodge a complaint with a competent supervisory authority. Withdrawal of consent does not affect the lawfulness of processing based on consent before its withdrawal.

If your request relates solely to account data processed independently by VATSIM, you may submit it through [VATSIM Membership Support](https://support.vatsim.net/open.php?topicId=2).
