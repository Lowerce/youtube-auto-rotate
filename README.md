# YouTube Auto Rotate · YouTube 自动转正视频

Automatically corrects sideways videos on standard YouTube watch pages. The script compares the direction of faces across a few playback frames, then rotates the picture when the evidence agrees. Open **↻ Rotate** in the top-left corner of the player to rotate manually, rescan, or turn automatic detection off.

自动识别 YouTube 普通播放页里的侧躺画面。多帧的人脸方向一致时，脚本会旋转画面。点击播放器左上角的 **↻ 转正**，可以手动旋转、重新检测，或关闭自动检测。

## 安装和使用 · Installation

Install Tampermonkey in Chrome or Edge, then open the published `youtube-auto-rotate.user.js` with Tampermonkey. Refresh an open YouTube watch page after installing. If you already installed an earlier version, update the existing script.

在 Chrome 或 Edge 安装 Tampermonkey，再用 Tampermonkey 打开发布的 `youtube-auto-rotate.user.js`。安装后刷新播放页。已安装旧版的用户可以直接更新现有脚本。

## 检测与隐私 · Detection and privacy

- Tampermonkey downloads two checksum-pinned model resources on installation. Playback frames are processed in the browser and never uploaded by this script.
- Automatic detection starts with a fast pico.js scan at 256 pixels on the long edge. If the orientation of a landscape frame is still unclear, a small BlazeFace model checks eye and mouth geometry across four orientations on up to four frames. The script can retry with focused or full-frame pico.js scans. Detection yields between short batches of work and samples at most 12 frames per scan.
- In the browser console, enable verbose messages and filter for `[YouTube Auto Rotate]` to inspect sample times, sizes, scores, votes and detection time.
- The script saves confirmed or manually selected orientations per video in Tampermonkey storage. Replays reuse the saved angle. **Rescan** clears the current video's saved angle and detects its orientation again.
- With small faces, blank scenes, or conflicting directions, the script can leave the picture unchanged. Use the player's rotation menu in those cases.
- The script targets desktop YouTube's ordinary `/watch` player. The separate Shorts interface and third-party embeds are outside its scope.

模型权重由脚本管理器下载并校验，播放帧在浏览器内处理。开头几帧证据不足时，脚本会少量补采后续画面。每条视频的确认角度或手动角度保存在 Tampermonkey 本地存储中。重播会恢复角度，点击 **重新检测** 会清除当前视频保存的角度并重新判断。远景、空镜或方向证据冲突时，可使用播放器菜单手动转正。适用于桌面版 YouTube 普通播放页。

自动检测先用 pico.js 快速检查首帧，长边缩到 256 像素。横屏画面方向仍不明确时，脚本才加载 BlazeFace 权重，最多检查四帧，其中一次留给稍后的画面。每帧对比四个方向，先排除眼睛和嘴位置不符合正立人脸的候选，再比较得分。证据仍不足时，脚本会用 pico.js 做局部或全图补采。每轮最多分析 12 帧，计算分段执行。要排查漏判，在浏览器控制台开启详细日志，筛选 `[YouTube Auto Rotate]`，可查看取样时间、尺寸、检测器、是否局部扫描、四方向得分（两种模型的分数不能直接比较）、五官方向检查结果、投票、计算耗时和播放器累计掉帧数。

## 许可证与致谢 · License and credits

The script is released under the MIT License. It includes an adapted [pico.js](https://github.com/nenadmarkus/picojs) runtime and uses the pinned [pico facefinder model](https://github.com/nenadmarkus/pico/tree/c2e81f9d23cc11d1a612fd21e4f9de0921a5d0d9/rnt/cascades) by Nenad Markuš and contributors. See the upstream [pico license](https://github.com/nenadmarkus/pico) and the paper [Object Detection with Pixel Intensity Comparisons Organized in Decision Trees](https://arxiv.org/abs/1305.4537).

The fallback uses the small-face output of [BlazeFace](https://github.com/tensorflow/tfjs-models/tree/master/blazeface) with [pinned model weights](https://cdn.jsdelivr.net/npm/local-tfjs-models@0.0.1/blazeface/google/model.json). The script implements the required inference operations locally without loading TensorFlow.js.
