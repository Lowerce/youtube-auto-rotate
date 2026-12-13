// ==UserScript==
// @name         YouTube Auto Rotate
// @name:zh-CN   YouTube 自动转正视频
// @namespace    urn:userscript:youtube-auto-rotate
// @version      0.2.7
// @description  Correct sideways YouTube videos with on-device face detection. Supports manual rotation during playback.
// @description:zh-CN 在浏览器本地识别侧躺画面，自动转正，也可临时手动旋转。
// @license      MIT
// @match        https://www.youtube.com/*
// @run-at       document-idle
// @noframes
// @sandbox      DOM
// @grant        GM_addStyle
// @grant        GM_getResourceURL
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @resource     faceCascade https://raw.githubusercontent.com/nenadmarkus/pico/c2e81f9d23cc11d1a612fd21e4f9de0921a5d0d9/rnt/cascades/facefinder#sha256=d8014993e7298c7b1865d1f8b855d6dbf4ec5c808bf879e2091ab6837abf90cd
// @resource     faceWeights https://cdn.jsdelivr.net/npm/local-tfjs-models@0.0.1/blazeface/google/group1-shard1of1#sha256=60b481ab6c19352673cdb21e02e639f90883db1393ac52d07c7ea4e1e11cb2cd
// ==/UserScript==

(() => {
  "use strict";

  const ANGLES = [0, 90, -90, 180];
  const QUICK_SCAN = {size: 256, spacing: 0.45, frames: 5, confirmations: 2};
  const RETRY_OFFSETS = [5, 8, 10.4, 11.4, 15, 21];
  const RETRY_CONFIRMATION_FRAMES = 3;
  const RETRY_CONFIRMATION_SPACING = 0.16;
  const RETRY_FRAME_LIMIT = 7;
  const DEEP_SCAN = {size: 384, spacing: 0.65, frames: 6, confirmations: 3};
  const MIN_SCORE = 7;
  const FOCUSED_SCAN = {size: 480};
  const LANDMARK_SCAN = {size: 384};
  const MIN_GAP = 3;
  const AUTO_SETTING = "auto-detect";
  const ROTATION_KEY_PREFIX = "rotation-v2:";
  let autoEnabled = GM_getValue(AUTO_SETTING, true);
  const labels = /^zh\b/i.test(navigator.language) ? {
    menu: "转正",
    left: "向左转 90°",
    right: "向右转 90°",
    flip: "旋转 180°",
    original: "原始方向",
    retry: "重新检测",
    autoOn: "自动检测：开",
    autoOff: "自动检测：关",
    manualMode: "自动检测已关闭",
    waiting: "等待播放",
    scanning: "正在检测画面朝向…",
    waitingForRetry: "等待后续画面…",
    manual: "已保存手动设置的方向",
    saved: "已应用上次保存的方向",
    corrected: "已自动转正",
    upright: "画面已正立",
    uncertain: "未确定朝向，可手动旋转或重新检测",
    unavailable: "自动检测不可用，可手动旋转",
  } : {
    menu: "Rotate",
    left: "Rotate left 90°",
    right: "Rotate right 90°",
    flip: "Rotate 180°",
    original: "Original orientation",
    retry: "Rescan",
    autoOn: "Auto-detection: on",
    autoOff: "Auto-detection: off",
    manualMode: "Auto-detection is off",
    waiting: "Waiting for playback",
    scanning: "Checking video orientation…",
    waitingForRetry: "Waiting for later frames…",
    manual: "Manual orientation saved",
    saved: "Saved orientation applied",
    corrected: "Orientation corrected",
    upright: "Video is already upright",
    uncertain: "Orientation unclear. Rotate manually or rescan.",
    unavailable: "Auto-detection unavailable. You can rotate manually.",
  };

  GM_addStyle(`
    .html5-video-player:not(.ad-showing):not(.ad-interrupting)
      video.html5-main-video[data-yt-auto-rotate] {
      transform: rotate(var(--yt-auto-rotate-angle)) scale(var(--yt-auto-rotate-scale)) !important;
      transform-origin: center !important;
    }
    .html5-video-player > .yt-auto-rotate-menu {
      position: absolute; z-index: 60; top: 8px; left: 8px; color: #fff;
      font: 13px/1.4 system-ui, sans-serif; text-align: start;
    }
    .html5-video-player.ad-showing > .yt-auto-rotate-menu,
    .html5-video-player.ad-interrupting > .yt-auto-rotate-menu,
    .html5-video-player.ytp-player-minimized > .yt-auto-rotate-menu {
      display: none;
    }
    .yt-auto-rotate-menu > summary {
      list-style: none; cursor: pointer; width: max-content; padding: 5px 9px;
      border-radius: 6px; background: #161616e8; user-select: none;
    }
    .yt-auto-rotate-menu > summary::-webkit-details-marker { display: none; }
    .yt-auto-rotate-menu > div {
      max-width: min(250px, 75vw); padding: 5px; margin-top: 3px;
      border-radius: 6px; background: #161616f5;
    }
    .yt-auto-rotate-menu output { display: block; padding: 5px 8px; color: #ddd; }
    .yt-auto-rotate-menu button {
      display: block; padding: 6px 8px; width: 100%; color: inherit;
      background: transparent; border: 0; border-radius: 4px;
      cursor: pointer; font: inherit; text-align: inherit;
    }
    .yt-auto-rotate-menu button:hover,
    .yt-auto-rotate-menu button:focus-visible { background: #424242; }
  `);

/*
 * Copyright (c) Nenad Markuš and pico.js contributors.
 * Source: https://github.com/nenadmarkus/picojs
 * Runtime reference: https://nenadmarkus.com/p/picojs-intro/demo/pico.js
 * Kept inline because the upstream demo uses implicit globals. This adaptation
 * keeps the detector scoped to the userscript and omits its frame-history helper.
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */
const pico = {};

pico.unpack_cascade = function(bytes)
{
	//
	const dview = new DataView(new ArrayBuffer(4));
	/*
		we skip the first 8 bytes of the cascade file
		(cascade version number and some data used during the learning process)
	*/
	let p = 8;
	/*
		read the depth (size) of each tree first: a 32-bit signed integer
	*/
	dview.setUint8(0, bytes[p+0]), dview.setUint8(1, bytes[p+1]), dview.setUint8(2, bytes[p+2]), dview.setUint8(3, bytes[p+3]);
	const tdepth = dview.getInt32(0, true);
	p = p + 4
	/*
		next, read the number of trees in the cascade: another 32-bit signed integer
	*/
	dview.setUint8(0, bytes[p+0]), dview.setUint8(1, bytes[p+1]), dview.setUint8(2, bytes[p+2]), dview.setUint8(3, bytes[p+3]);
	const ntrees = dview.getInt32(0, true);
	p = p + 4
	/*
		read the actual trees and cascade thresholds
	*/
	const tcodes_ls = [];
	const tpreds_ls = [];
	const thresh_ls = [];
	for(let t=0; t<ntrees; ++t)
	{
		// read the binary tests placed in internal tree nodes
		Array.prototype.push.apply(tcodes_ls, [0, 0, 0, 0]);
		Array.prototype.push.apply(tcodes_ls, bytes.slice(p, p+4*Math.pow(2, tdepth)-4));
		p = p + 4*Math.pow(2, tdepth)-4;
		// read the prediction in the leaf nodes of the tree
		for(let i=0; i<Math.pow(2, tdepth); ++i)
		{
			dview.setUint8(0, bytes[p+0]), dview.setUint8(1, bytes[p+1]), dview.setUint8(2, bytes[p+2]), dview.setUint8(3, bytes[p+3]);
			tpreds_ls.push(dview.getFloat32(0, true));
			p = p + 4;
		}
		// read the threshold
		dview.setUint8(0, bytes[p+0]), dview.setUint8(1, bytes[p+1]), dview.setUint8(2, bytes[p+2]), dview.setUint8(3, bytes[p+3]);
		thresh_ls.push(dview.getFloat32(0, true));
		p = p + 4;
	}
	const tcodes = new Int8Array(tcodes_ls);
	const tpreds = new Float32Array(tpreds_ls);
	const thresh = new Float32Array(thresh_ls);
	/*
		construct the classification function from the read data
	*/
	const leavesPerTree = 2 ** tdepth;
	function classify_region(r, c, s, pixels, ldim)
	{
		 r = 256*r;
		 c = 256*c;
		 let root = 0;
		 let o = 0.0;

		 for(let i=0; i<ntrees; ++i)
		 {
			let idx = 1;
			for (let depth = 0; depth < tdepth; depth++) {
				const offset = root + 4 * idx;
				const firstRow = (r + tcodes[offset] * s) >> 8;
				const firstColumn = (c + tcodes[offset + 1] * s) >> 8;
				const secondRow = (r + tcodes[offset + 2] * s) >> 8;
				const secondColumn = (c + tcodes[offset + 3] * s) >> 8;
				idx = 2 * idx + (pixels[firstRow * ldim + firstColumn] <=
					pixels[secondRow * ldim + secondColumn]);
			}

			 o = o + tpreds[leavesPerTree*i + idx-leavesPerTree];

			 if(o<=thresh[i])
				 return -1;

			 root += 4*leavesPerTree;
		}
		return o - thresh[ntrees-1];
	}
	/*
		we're done
	*/
	return classify_region;
}

pico.run_cascade = async function(image, classify_region, params, timing, shouldContinue)
{
	const pixels = image.pixels;
	const nrows = image.nrows;
	const ncols = image.ncols;
	const ldim = image.ldim;

	const shiftfactor = params.shiftfactor;
	const minsize = params.minsize;
	const maxsize = params.maxsize;
	const scalefactor = params.scalefactor;

	let scale = minsize;
	const detections = [];

	while(scale<=maxsize)
	{
		const step = Math.max(shiftfactor*scale, 1) >> 0; // '>>0' transforms this number to int
		const offset = (scale/2 + 1) >> 0;

		for(let r=offset; r<=nrows-offset; r+=step)
		{
			// Keep each scan interruptible even when a single angle is expensive.
			if (performance.now() - timing.start >= 5) {
				endSlice(timing);
				if (typeof globalThis.scheduler?.yield === "function") {
					await globalThis.scheduler.yield();
				} else {
					await new Promise(resolve => setTimeout(resolve, 0));
				}
				if (!shouldContinue()) return null;
				timing.start = performance.now();
			}
			for(let c=offset; c<=ncols-offset; c+=step)
			{
				const q = classify_region(r, c, scale, pixels, ldim);
				if (q > 0.0)
					detections.push([r, c, scale, q]);
			}
		}

		scale = scale*scalefactor;
	}

    return detections;
}

pico.cluster_detections = function(dets, iouthreshold)
{
	/*
		sort detections by their score
	*/
	dets = dets.sort(function(a, b) {
		return b[3] - a[3];
	});
	/*
		this helper function calculates the intersection over union for two detections
	*/
	function calculate_iou(det1, det2)
	{
		// unpack the position and size of each detection
		const r1=det1[0], c1=det1[1], s1=det1[2];
		const r2=det2[0], c2=det2[1], s2=det2[2];
		// calculate detection overlap in each dimension
		const overr = Math.max(0, Math.min(r1+s1/2, r2+s2/2) - Math.max(r1-s1/2, r2-s2/2));
		const overc = Math.max(0, Math.min(c1+s1/2, c2+s2/2) - Math.max(c1-s1/2, c2-s2/2));
		// calculate and return IoU
		return overr*overc/(s1*s1+s2*s2-overr*overc);
	}
	/*
		do clustering through non-maximum suppression
	*/
	const assignments = new Array(dets.length).fill(0);
	const clusters = [];
	for(let i=0; i<dets.length; ++i)
	{
		// is this detection assigned to a cluster?
		if(assignments[i]==0)
		{
			// it is not:
			// now we make a cluster out of it and see whether some other detections belong to it
			let r=0.0, c=0.0, s=0.0, q=0.0, n=0;
			for(let j=i; j<dets.length; ++j)
				if(calculate_iou(dets[i], dets[j])>iouthreshold)
				{
					assignments[j] = 1;
					r = r + dets[j][0];
					c = c + dets[j][1];
					s = s + dets[j][2];
					q = q + dets[j][3];
					n = n + 1;
				}
			// make a cluster representative
			clusters.push([r/n, c/n, s/n, q]);
		}
	}

	return clusters;
}

  let detectFace;
  let active;

  function loadDetector() {
    if (!detectFace) {
      const resource = GM_getResourceURL("faceCascade", false);
      if (!resource || !/^data:[^,]*;base64,/i.test(resource)) {
        throw new Error("Face detector weights unavailable");
      }
      const bytes = Uint8Array.from(atob(resource.slice(resource.indexOf(",") + 1)),
        char => char.charCodeAt(0));
      if (bytes.length !== 239632) throw new Error("Unexpected face detector data");
      detectFace = pico.unpack_cascade(bytes);
    }
    return detectFace;
  }

  // BlazeFace 128x128, small-face head only. Offsets in float32 units in
  // local-tfjs-models@0.0.1/blazeface/google (weightsManifest order).
  function prepareFaceNet(weights) {
    function kernel(offset, inputs, outputs) {
      const transposed = new Float32Array(inputs * outputs);
      for (let i = 0; i < inputs; i++) {
        for (let j = 0; j < outputs; j++) transposed[j * inputs + i] = weights[offset + i * outputs + j];
      }
      return transposed;
    }
    const layers = [
      // output channels, depthwise kernel, pointwise kernel, bias, stride
      [24, 78690, 11040, 11712, 1], [28, 78914, 11736, 12408, 1],
      [32, 79130, 12436, 13332, 2], [36, 79382, 13364, 14516, 1],
      [42, 79678, 14552, 16064, 1], [48, 80002, 16106, 18122, 2],
      [56, 80388, 18170, 20858, 1], [64, 80820, 20914, 24498, 1],
      [72, 81324, 24562, 29170, 1], [80, 81900, 29242, 35002, 1],
      [88, 82548, 35082, 42122, 1],
    ];
    let channels = 24;
    const blocks = layers.map(([out, depth, point, bias, stride]) => {
      const block = {out, depth, matrix: kernel(point, channels, out), bias, stride};
      channels = out;
      return block;
    });
    return {weights, blocks, first: kernel(0, 75, 24), a: new Float32Array(64*64*28),
      b: new Float32Array(64*64*28), patch: new Float32Array(88)};
  }

  function* inferFace(net, rgba) {
    const {weights, blocks, first, patch} = net;
    let src = net.a, dst = net.b;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        let p = 0;
        for (let i = 2*y - 1; i <= 2*y + 3; i++) {
          for (let j = 2*x - 1; j <= 2*x + 3; j++) {
            const index = (128*i + j) * 4;
            const inside = i >= 0 && i < 128 && j >= 0 && j < 128;
            for (let k = 0; k < 3; k++) patch[p++] = inside ? rgba[index+k] / 127.5 - 1 : 0;
          }
        }
        for (let c = 0; c < 24; c++) {
          let sum = weights[11016+c];
          for (let k = 0; k < 75; k++) sum += patch[k] * first[75*c+k];
          src[(64*y+x)*24+c] = Math.max(0, sum);
        }
      }
      yield;
    }
    let size = 64, channels = 24;
    for (const {out, depth, matrix, bias, stride} of blocks) {
      const next = size / stride;
      const row = size * channels;
      for (let y = 0; y < next; y++) {
        for (let x = 0; x < next; x++) {
          const base = (y*size+x)*stride*channels;
          patch.fill(0);
          for (let i = 0; i < 3; i++) {
            const iy = y*stride + i + stride - 2;
            if (iy < 0 || iy >= size) continue;
            for (let j = 0; j < 3; j++) {
              const ix = x*stride + j + stride - 2;
              if (ix < 0 || ix >= size) continue;
              const offset = (iy*size+ix)*channels;
              const filter = depth + (3*i+j)*channels;
              for (let k = 0; k < channels; k++) patch[k] += src[offset+k]*weights[filter+k];
            }
          }
          for (let c = 0; c < out; c++) {
            let sum = weights[bias+c];
            for (let k = 0; k < channels; k++) sum += patch[k]*matrix[c*channels+k];
            if (c < channels) {
              const idx = base+c;
              sum += stride === 1 ? src[idx] : Math.max(src[idx], src[idx+channels],
                src[idx+row], src[idx+row+channels]);
            }
            dst[(y*next+x)*out+c] = Math.max(0, sum);
          }
        }
        yield;
      }
      [src, dst] = [dst, src];
      size = next;
      channels = out;
    }
    let logit = -Infinity, anchor = 0;
    for (let i = 0; i < 512; i++) {
      const start = (i >> 1)*88;
      let score = weights[83444+(i%2)];
      for (let c = 0; c < 88; c++) score += src[start+c]*weights[83268+2*c+i%2];
      if (score > logit) { logit = score; anchor = i; }
    }
    const points = [];
    for (let i = 0; i < 12; i++) {
      const index = 16*(anchor%2)+i;
      let value = weights[91096+index];
      for (let c = 0; c < 88; c++) value += src[(anchor >> 1)*88+c]*weights[88280+32*c+index];
      points.push(value);
    }
    return {score: 1 / (1 + Math.exp(-logit)), points};
  }

  let faceNet, netUnavailable = false;
  function loadFaceNet() {
    if (faceNet) return faceNet;
    try {
      const url = GM_getResourceURL("faceWeights", false);
      const binary = atob(url.slice(url.indexOf(",") + 1));
      if (binary.length !== 401768) throw new Error("Unexpected BlazeFace weights");
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
      faceNet = prepareFaceNet(new Float32Array(bytes.buffer));
      return faceNet;
    } catch (error) {
      netUnavailable = true;
      console.warn("[YouTube Auto Rotate] Using pico only", error);
      return null;
    }
  }

  async function scanLandmarks(frame, input, shouldContinue) {
    const timing = {start: 0, total: 0, longest: 0};
    const scores = [];
    input.width = input.height = 128;
    const ctx = input.getContext("2d", {willReadFrequently: true});
    const side = Math.min(frame.width, frame.height);
    for (const angle of ANGLES) {
      await yieldToPage();
      if (!shouldContinue()) return null;
      timing.start = performance.now();
      // Center a square near the upper third for portrait candidates.
      const shift = Math.abs(angle) === 90 ? Math.sign(angle) * (frame.width - side) * 0.34 : 0;
      ctx.setTransform(128/side, 0, 0, 128/side, 64, 64);
      ctx.rotate(angle * Math.PI / 180);
      ctx.drawImage(frame, -frame.width/2 + shift, -frame.height/2);
      const iter = inferFace(faceNet, ctx.getImageData(0, 0, 128, 128).data);
      let step;
      while (!(step = iter.next()).done) {
        if (performance.now() - timing.start < 4) continue;
        endSlice(timing);
        if (typeof globalThis.scheduler?.yield === "function") await globalThis.scheduler.yield();
        else await new Promise(resolve => setTimeout(resolve, 0));
        if (!shouldContinue()) return null;
        timing.start = performance.now();
      }
      endSlice(timing);
      const {score, points} = step.value;
      const [, , width, height, lx, ly, rx, ry, , , , mouthY] = points;
      const upright = rx-lx > width*0.17 && Math.abs(ly-ry) < (rx-lx)*0.8 &&
        mouthY-(ly+ry)/2 > height*0.2;
      scores.push({angle, score, upright});
    }
    scores.sort((a,b) => Number(b.upright) - Number(a.upright) || b.score - a.score);
    const [best, next] = scores;
    // A sideways face can still score highly. Compare only plausible upright poses.
    const clear = !next.upright || best.score - next.score >= 0.15;
    const threshold = best.angle === 180 ? 0.99 : 0.90;
    const angle = best.upright && best.score >= threshold && clear ? best.angle : null;
    return {angle, scores, detectionMs: timing.total, longestSliceMs: timing.longest};
  }

  function captureFrame(canvas, video, size) {
    const scale = Math.min(1, size / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  }

  function endSlice(timing) {
    const duration = performance.now() - timing.start;
    timing.total += duration;
    timing.longest = Math.max(timing.longest, duration);
  }

  async function faceScore(frame, input, angle, detector, timing, shouldContinue, focused) {
    const swapsAxes = Math.abs(angle) === 90;
    const width = swapsAxes ? frame.height : frame.width;
    const height = swapsAxes ? frame.width : frame.height;
    // Position the crop in each candidate orientation before scanning small faces.
    input.width = focused ? Math.round(width * 0.72) : width;
    input.height = focused ? Math.ceil(height * 0.36) : height;
    const context = input.getContext("2d", {willReadFrequently: true});
    context.translate(input.width / 2, height / 2);
    context.rotate(angle * Math.PI / 180);
    context.drawImage(frame, -frame.width / 2, -frame.height / 2);
    const {data} = context.getImageData(0, 0, input.width, input.height);
    const pixels = new Uint8Array(input.width * input.height);
    for (let i = 0, j = 0; i < pixels.length; i++, j += 4) {
      pixels[i] = (77 * data[j] + 150 * data[j + 1] + 29 * data[j + 2]) >> 8;
    }
    const hits = await pico.run_cascade(
      {pixels, nrows: input.height, ncols: input.width, ldim: input.width},
      detector,
      focused
        ? {shiftfactor: 0.045, minsize: 32, maxsize: 76, scalefactor: 1.15}
        : {shiftfactor: 0.12, minsize: 20, maxsize: Math.min(input.width, input.height), scalefactor: 1.15},
      timing, shouldContinue,
    );
    if (!hits) return null;
    return Math.max(0, ...pico.cluster_detections(hits, 0.2).map(hit => hit[3]));
  }

  function yieldToPage() {
    return new Promise(resolve => {
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(resolve, {timeout: 250});
      } else {
        setTimeout(resolve, 16);
      }
    });
  }

  async function classifyFrame(detector, frame, input, shouldContinue, focused) {
    const scores = [];
    const timing = {start: 0, total: 0, longest: 0};
    for (const angle of ANGLES) {
      await yieldToPage();
      if (!shouldContinue()) return null;
      timing.start = performance.now();
      const score = await faceScore(frame, input, angle, detector, timing, shouldContinue, focused);
      if (score === null) return null;
      endSlice(timing);
      scores.push({angle, score});
    }
    scores.sort((a, b) => b.score - a.score);
    const [best, next] = scores;
    const gap = best.score - next.score;
    const angle = best.score >= MIN_SCORE && gap >= MIN_GAP ? best.angle : null;
    return {angle, scores, detectionMs: timing.total, longestSliceMs: timing.longest};
  }

  function finishScan(session, angle = null) {
    console.debug("[YouTube Auto Rotate] result", JSON.stringify({angle, votes: session.votes}));
    if (angle === null) {
      session.status = labels.uncertain;
    } else {
      session.angle = angle;
      GM_setValue(session.rotationKey, angle);
      session.status = angle === 0 ? labels.upright : labels.corrected;
      applyRotation(session);
    }
    session.done = true;
    updateMenu(session);
  }

  function resetScan(session) {
    session.scanVersion++;
    session.votes = [];
    session.landmarkCount = 0;
    session.lastTime = null;
    session.firstSampleTime = null;
    session.followUpsLeft = 0;
    session.done = false;
    session.status = labels.waiting;
  }

  function restoreSavedAngle(session) {
    const angle = GM_getValue(session.rotationKey, null);
    session.done = ANGLES.includes(angle);
    session.angle = session.done ? angle : 0;
    session.status = session.done ? labels.saved :
      (autoEnabled ? labels.waiting : labels.manualMode);
  }

  function isAd(player) {
    return player.matches(".ad-showing, .ad-interrupting");
  }

  function currentVideoId() {
    if (location.pathname !== "/watch") return null;
    const id = new URLSearchParams(location.search).get("v");
    return /^[\w-]{11}$/.test(id ?? "") ? id : null;
  }

  function isCurrent(session, version) {
    return active === session && session.scanVersion === version &&
      currentVideoId() === session.id && session.video.isConnected &&
      !document.hidden && !isAd(session.player);
  }

  function nextRetryTime({firstSampleTime, lastTime}) {
    const offset = RETRY_OFFSETS.find(seconds => firstSampleTime + seconds > lastTime);
    return offset === undefined ? null : firstSampleTime + offset;
  }

  function samplePlan(session) {
    const count = session.votes.length;
    // A missed first frame needs another detector. Reserve one attempt for
    // a later pose instead of spending the entire budget on adjacent frames.
    const start = session.votes[0] === null ? 1 : 2;
    const retry = count >= QUICK_SCAN.frames && !session.followUpsLeft;
    if (!netUnavailable && session.video.videoWidth > session.video.videoHeight &&
        count >= start && (session.landmarkCount < 3 || (retry && session.landmarkCount === 3))) {
      return LANDMARK_SCAN;
    }
    if (session.deep) return DEEP_SCAN;
    if (count < 2) return QUICK_SCAN;
    const {videoWidth, videoHeight} = session.video;
    if (videoWidth >= FOCUSED_SCAN.size && videoWidth > videoHeight && count < 6) return FOCUSED_SCAN;
    if (count < QUICK_SCAN.frames) return DEEP_SCAN;
    return (count - QUICK_SCAN.frames) % 2 === 0 ? DEEP_SCAN : QUICK_SCAN;
  }

  async function sampleIfReady(session) {
    const {video, player} = session;
    if (session.done || (!autoEnabled && !session.deep) || session.busy || isAd(player) || video.paused || video.seeking ||
        document.hidden ||
        video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

    const scan = session.deep ? DEEP_SCAN : QUICK_SCAN;
    const time = video.currentTime;
    // Leave the first decoded frame to the player during startup.
    if (time < 0.15) return;
    if (session.lastTime !== null && time < session.lastTime) {
      resetScan(session);
    }
    const retrying = !session.deep && session.votes.length >= scan.frames;
    const confirming = session.followUpsLeft > 0;
    const spacing = confirming ? RETRY_CONFIRMATION_SPACING : scan.spacing;
    if (session.lastTime !== null && time - session.lastTime < spacing) return;
    if (retrying && !confirming) {
      const retryTime = nextRetryTime(session);
      if (retryTime !== null && time < retryTime) return;
    }

    const version = session.scanVersion;
    const shouldContinue = () => isCurrent(session, version) && !video.paused && !video.seeking;
    session.busy = true;
    session.status = labels.scanning;
    updateMenu(session);
    try {
      await yieldToPage();
      if (!shouldContinue() || video.paused || document.hidden) return;
      let plan = samplePlan(session);
      if (plan === LANDMARK_SCAN && !loadFaceNet()) plan = FOCUSED_SCAN;
      const landmarks = plan === LANDMARK_SCAN;
      const focused = plan === FOCUSED_SCAN;
      captureFrame(session.frame, video, plan.size);
      session.lastTime = video.currentTime;
      const result = landmarks
        ? await scanLandmarks(session.frame, session.input, shouldContinue)
        : await classifyFrame(loadDetector(), session.frame, session.input, shouldContinue, focused);
      if (!result || !shouldContinue()) return;
      const {angle, scores, detectionMs} = result;
      console.debug("[YouTube Auto Rotate] sample", JSON.stringify({
        sample: session.votes.length + 1, time: session.lastTime, width: session.frame.width, height: session.frame.height,
        detector: landmarks ? "blazeface" : "pico", focused, scores, angle,
        detectionMs, longestSliceMs: result.longestSliceMs,
        droppedFrames: video.getVideoPlaybackQuality?.().droppedVideoFrames,
      }));
      session.firstSampleTime ??= session.lastTime;
      session.votes.push(angle);
      if (confirming) session.followUpsLeft--;
      if (!session.deep && angle !== null) session.followUpsLeft = RETRY_CONFIRMATION_FRAMES;
      if (landmarks) session.landmarkCount++;
      const confirmed = session.votes.filter(vote => vote !== null);
      if (new Set(confirmed).size > 1) {
        finishScan(session);
      } else if (confirmed.length >= scan.confirmations) {
        finishScan(session, confirmed[0]);
      } else if (session.votes.length >= scan.frames) {
        if (session.deep || session.votes.length >= scan.frames + RETRY_FRAME_LIMIT ||
          (session.followUpsLeft === 0 && nextRetryTime(session) === null)) {
          finishScan(session);
        } else {
          session.status = labels.waitingForRetry;
          updateMenu(session);
        }
      }
    } catch (error) {
      if (!shouldContinue()) return;
      session.done = true;
      session.status = labels.unavailable;
      updateMenu(session);
      console.warn("[YouTube Auto Rotate] Detection unavailable:", error);
    } finally {
      session.busy = false;
      if (!session.done && video.ended && isCurrent(session, version)) finishScan(session);
    }
  }

  function clearRotation(video) {
    video.removeAttribute("data-yt-auto-rotate");
    video.style.removeProperty("--yt-auto-rotate-angle");
    video.style.removeProperty("--yt-auto-rotate-scale");
  }

  function applyRotation({player, video, angle}) {
    const width = video.offsetWidth;
    const height = video.offsetHeight;
    if (!angle || !width || !height || !player.clientWidth || !player.clientHeight) {
      clearRotation(video);
      return;
    }
    const swapsAxes = Math.abs(angle) === 90;
    const scale = Math.min(player.clientWidth / (swapsAxes ? height : width),
      player.clientHeight / (swapsAxes ? width : height));
    video.style.setProperty("--yt-auto-rotate-angle", `${angle}deg`);
    video.style.setProperty("--yt-auto-rotate-scale", String(scale));
    video.setAttribute("data-yt-auto-rotate", "");
  }

  function updateMenu(session) {
    session.statusOutput.textContent = session.status;
    session.autoToggle.textContent = autoEnabled ? labels.autoOn : labels.autoOff;
    session.autoToggle.setAttribute("aria-pressed", String(autoEnabled));
    session.menu.querySelector("summary").title = session.status;
    for (const button of session.menu.querySelectorAll("button[data-angle]")) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.angle) === session.angle));
    }
  }

  function chooseAngle(session, angle) {
    session.scanVersion++;
    session.angle = angle;
    session.done = true;
    session.status = labels.manual;
    GM_setValue(session.rotationKey, angle);
    applyRotation(session);
    updateMenu(session);
  }

  function buildMenu(session) {
    const menu = document.createElement("details");
    menu.className = "yt-auto-rotate-menu";
    const summary = document.createElement("summary");
    summary.textContent = `↻ ${labels.menu}`;
    const panel = document.createElement("div");
    const output = document.createElement("output");
    output.setAttribute("aria-live", "polite");
    panel.append(output);
    for (const [title, angle] of [
      [labels.left, -90], [labels.right, 90], [labels.flip, 180], [labels.original, 0],
      [labels.retry, null],
    ]) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = title;
      if (angle !== null) button.dataset.angle = String(angle);
      button.addEventListener("click", () => {
        if (angle !== null) {
          chooseAngle(session, angle);
        } else {
          GM_deleteValue(session.rotationKey);
          session.deep = true;
          session.angle = 0;
          resetScan(session);
          applyRotation(session);
          updateMenu(session);
          sampleIfReady(session);
        }
      });
      panel.append(button);
    }
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.addEventListener("click", () => {
      autoEnabled = !autoEnabled;
      GM_setValue(AUTO_SETTING, autoEnabled);
      session.deep = false;
      if (!session.done) {
        resetScan(session);
        if (!autoEnabled) session.status = labels.manualMode;
      }
      updateMenu(session);
    });
    session.autoToggle = toggle;
    panel.append(toggle);
    menu.addEventListener("click", event => event.stopPropagation());
    for (const name of ["keydown", "keypress", "keyup"]) {
      menu.addEventListener(name, event => {
        if (name === "keydown" && event.key === "Escape" && menu.open) {
          menu.open = false;
          summary.focus();
        }
        event.stopPropagation();
      });
    }
    menu.append(summary, panel);
    session.statusOutput = output;
    return menu;
  }

  function beginSession(id, player, video) {
    const input = document.createElement("canvas");
    const session = {
      id, player, video, input,
      rotationKey: ROTATION_KEY_PREFIX + id,
      frame: document.createElement("canvas"),
      deep: false,
      busy: false,
      scanVersion: 0,
      votes: [],
      landmarkCount: 0,
      lastTime: null,
      firstSampleTime: null,
      followUpsLeft: 0,
    };
    restoreSavedAngle(session);
    session.menu = buildMenu(session);
    session.resize = new ResizeObserver(() => applyRotation(session));
    session.resize.observe(player);
    session.resize.observe(video);
    session.onSeek = () => {
      if (!session.done && (autoEnabled || session.deep) && !isAd(player)) {
        console.debug("[YouTube Auto Rotate] seek reset", JSON.stringify({
          from: session.lastTime, to: video.currentTime, samples: session.votes.length,
        }));
        resetScan(session);
        updateMenu(session);
      }
    };
    session.onEnded = () => {
      if (!isAd(player)) session.ended = true;
      if (!session.done && (autoEnabled || session.deep) && !session.busy && !isAd(player)) {
        finishScan(session);
      }
    };
    session.onPlaying = () => {
      if (session.ended) {
        session.ended = false;
        session.deep = false;
        resetScan(session);
        restoreSavedAngle(session);
        applyRotation(session);
        updateMenu(session);
      }
      sampleIfReady(session);
    };
    video.addEventListener("playing", session.onPlaying);
    video.addEventListener("seeking", session.onSeek);
    video.addEventListener("ended", session.onEnded);
    player.append(session.menu);
    updateMenu(session);
    applyRotation(session);
    return session;
  }

  function endSession() {
    if (!active) return;
    active.resize.disconnect();
    active.video.removeEventListener("playing", active.onPlaying);
    active.video.removeEventListener("seeking", active.onSeek);
    active.video.removeEventListener("ended", active.onEnded);
    active.menu.remove();
    clearRotation(active.video);
    active = null;
  }

  function refresh() {
    const id = currentVideoId();
    if (!id) {
      endSession();
      return;
    }
    const watch = document.querySelector("ytd-watch-flexy[video-id]:not([hidden])");
    const player = document.querySelector("#movie_player.html5-video-player");
    const video = player?.querySelector("video.html5-main-video");
    if (!video || (watch && watch.getAttribute("video-id") !== id)) {
      endSession();
      return;
    }
    if (!active || active.id !== id || active.video !== video || active.player !== player) {
      endSession();
      active = beginSession(id, player, video);
    }
    if (!active.menu.isConnected) player.append(active.menu);
    sampleIfReady(active);
  }

  document.addEventListener("yt-navigate-finish", refresh);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("popstate", refresh);
  window.setInterval(refresh, 200);
  refresh();
})();
