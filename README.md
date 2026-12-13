# YouTube Auto Rotate · YouTube 自动转正视频

Automatically corrects sideways videos on standard YouTube watch pages. The script compares the direction of faces across a few playback frames, then rotates the picture when the evidence agrees. Open **↻ Rotate** in the top-left corner of the player to rotate manually, rescan, or turn automatic detection off.

自动识别 YouTube 普通播放页里的侧躺画面。多帧的人脸方向一致时，脚本会旋转画面。点击播放器左上角的 **↻ 转正**，可以手动旋转、重新检测，或关闭自动检测。

## 安装和使用 · Installation

Install Tampermonkey in Chrome or Edge, then open the published `youtube-auto-rotate.user.js` with Tampermonkey. Refresh an open YouTube watch page after installing. If you already installed an earlier version, update the existing script.

在 Chrome 或 Edge 安装 Tampermonkey，再用 Tampermonkey 打开发布的 `youtube-auto-rotate.user.js`。安装后刷新播放页。已安装旧版的用户可以直接更新现有脚本。

## 检测与隐私 · Detection and privacy

- The download includes a face detector. Tampermonkey fetches its checksum-pinned model resource. Playback frames are processed in the browser and never uploaded by this script.
- Automatic detection starts at 256 pixels on the long edge. For landscape frames, it can also check the upper center of each possible orientation at 480 pixels to find small faces. Later retries alternate between full frames at 384 and 256 pixels. Detection yields between short batches of work and samples at most 12 frames per scan.
- In the browser console, enable verbose messages and filter for `[YouTube Auto Rotate]` to inspect sample times, sizes, scores, votes and detection time.
- The script saves confirmed or manually selected orientations per video in Tampermonkey storage. Replays reuse the saved angle. **Rescan** clears the current video's saved angle and detects its orientation again.
- With small faces, blank scenes, or conflicting directions, the script can leave the picture unchanged. Use the player's rotation menu in those cases.
- The script targets desktop YouTube's ordinary `/watch` player. The separate Shorts interface and third-party embeds are outside its scope.

模型权重由脚本管理器下载并校验，播放帧在浏览器内处理。开头几帧证据不足时，脚本会少量补采后续画面。每条视频的确认角度或手动角度保存在 Tampermonkey 本地存储中。重播会恢复角度，点击 **重新检测** 会清除当前视频保存的角度并重新判断。远景、空镜或方向证据冲突时，可使用播放器菜单手动转正。适用于桌面版 YouTube 普通播放页。

自动检测先把长边缩到 256 像素。横屏画面方向不明时，脚本会在长边 480 像素的画面中，针对每个候选方向加密扫描上方中央区域，寻找较小的人脸。后续补采交替使用 384 和 256 像素的全画面。每轮最多分析 12 帧，计算分段执行。要排查漏判，在浏览器控制台开启详细日志，筛选 `[YouTube Auto Rotate]`，可查看取样时间、尺寸、是否局部扫描、四方向得分、投票、计算耗时和播放器累计掉帧数。

## 许可证与致谢 · License and credits

The script is released under the MIT License. It includes an adapted [pico.js](https://github.com/nenadmarkus/picojs) runtime and uses the pinned [pico facefinder model](https://github.com/nenadmarkus/pico/tree/c2e81f9d23cc11d1a612fd21e4f9de0921a5d0d9/rnt/cascades) by Nenad Markuš and contributors. See the upstream [pico license](https://github.com/nenadmarkus/pico) and the paper [Object Detection with Pixel Intensity Comparisons Organized in Decision Trees](https://arxiv.org/abs/1305.4537).
