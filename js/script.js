// ===== DOM 元素 =====
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

const mainVideo = $("#mainVideo");
const placeholder = $("#placeholder");
const videoTitle = $("#videoTitle");
const videoDesc = $("#videoDesc");
const videoViews = $("#videoViews");
const videoDate = $("#videoDate");
const videoSize = $("#videoSize");
const videoGrid = $("#videoGrid");
const emptyState = $("#emptyState");
const videoCount = $("#videoCount");
const btnDelete = $("#btnDelete");
const fileInput = $("#fileInput");
const uploadArea = $("#uploadArea");

let videos = [];
let currentVideo = null;

// ===== 标签切换 =====
function switchTab(tab) {
  $$(".nav-item").forEach((el) => el.classList.remove("active"));
  const tabs = { all: 0, upload: 1, share: 2 };
  $$(".nav-item")[tabs[tab] || 0].classList.add("active");

  $("#playerSection").style.display = tab === "all" ? "" : "none";
  $("#listSection").style.display = tab === "all" ? "" : "none";
  $("#uploadSection").style.display = tab === "upload" ? "" : "none";
  $("#shareSection").style.display = tab === "share" ? "" : "none";

  if (tab === "share") loadShareInfo();
}

// ===== 加载视频列表 =====
async function loadVideos() {
  try {
    const res = await fetch("/api/videos");
    videos = await res.json();
    renderVideoList();
    updateShareDot();
  } catch (e) {
    console.error("加载视频列表失败", e);
  }
}

function updateShareDot() {
  const dot = $("#shareDot");
  if (dot) {
    dot.className = "share-dot" + (videos.length > 0 ? "" : " off");
  }
}

function renderVideoList() {
  videoCount.textContent = videos.length > 0 ? `共 ${videos.length} 个视频` : "";

  if (videos.length === 0) {
    videoGrid.innerHTML = "";
    emptyState.style.display = "";
    return;
  }

  emptyState.style.display = "none";
  videoGrid.innerHTML = videos
    .map(
      (v) => `
    <div class="video-card ${currentVideo && currentVideo.id === v.id ? "active" : ""}"
         onclick="playVideo('${escapeHtml(v.id)}')">
      <div class="card-thumb">
        <img src="${v.poster || "/api/thumb/" + encodeURIComponent(v.id)}"
             alt="${escapeHtml(v.title)}"
             loading="lazy">
        <div class="overlay"><span class="icon">▶</span></div>
        ${v.duration ? `<span class="card-duration">${escapeHtml(v.duration)}</span>` : ""}
      </div>
      <div class="card-body">
        <div class="card-title">${escapeHtml(v.title)}</div>
        <div class="card-meta">
          ${v.views ? `<span>${v.views} 次播放</span>` : ""}
          ${v.date ? `<span>${v.date}</span>` : ""}
          ${v.size ? `<span>${formatSize(v.size)}</span>` : ""}
        </div>
      </div>
    </div>`
    )
    .join("");
}

function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

function formatSize(bytes) {
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

// ===== 播放视频 =====
function playVideo(videoId) {
  const video = videos.find((v) => v.id === videoId);
  if (!video) return;

  currentVideo = video;

  mainVideo.src = video.url;
  mainVideo.classList.add("active");
  mainVideo.play().catch(() => {});

  placeholder.classList.add("hidden");
  videoTitle.textContent = video.title;
  videoDesc.textContent = video.desc || "";
  videoViews.textContent = video.views ? `${video.views} 次播放` : "";
  videoDate.textContent = video.date || "";
  videoSize.textContent = video.size ? formatSize(video.size) : "";

  // 演示视频不显示删除按钮
  btnDelete.style.display = video.id.startsWith("_demo_") ? "none" : "";
  renderVideoList();

  $(".player-container").scrollIntoView({ behavior: "smooth", block: "start" });
}

// ===== 删除视频 =====
async function deleteCurrentVideo() {
  if (!currentVideo) return;
  const ok = confirm(`确定要删除「${currentVideo.title}」吗？此操作不可恢复。`);
  if (!ok) return;

  try {
    await fetch("/api/video/" + encodeURIComponent(currentVideo.id), { method: "DELETE" });
    currentVideo = null;
    mainVideo.classList.remove("active");
    mainVideo.src = "";
    placeholder.classList.remove("hidden");
    videoTitle.textContent = "选择一个视频";
    videoDesc.textContent = "从下方视频列表中点击你想观看的内容";
    videoViews.textContent = videoDate.textContent = videoSize.textContent = "";
    btnDelete.style.display = "none";
    loadVideos();
  } catch (e) {
    alert("删除失败: " + e.message);
  }
}

// ===== 上传 =====
uploadArea.addEventListener("click", () => fileInput.click());

uploadArea.addEventListener("dragover", (e) => {
  e.preventDefault();
  uploadArea.classList.add("drag-over");
});
uploadArea.addEventListener("dragleave", () => uploadArea.classList.remove("drag-over"));
uploadArea.addEventListener("drop", (e) => {
  e.preventDefault();
  uploadArea.classList.remove("drag-over");
  const file = e.dataTransfer.files[0];
  if (file) selectFile(file);
});
fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) selectFile(fileInput.files[0]);
});

let selectedFile = null;
function selectFile(file) {
  if (!file.type.startsWith("video/")) {
    alert("请选择视频文件");
    return;
  }
  selectedFile = file;
  $("#uploadPreview").textContent = `已选择: ${file.name} (${formatSize(file.size)})`;
  $("#uploadForm").style.display = "";
  $("#uploadTitle").value = file.name.replace(/\.[^.]+$/, "");
  $("#uploadDesc").value = "";
  $("#uploadProgress").style.display = "none";
  $("#btnSubmit").disabled = false;
}

function cancelUpload() {
  selectedFile = null;
  fileInput.value = "";
  $("#uploadForm").style.display = "none";
  $("#uploadProgress").style.display = "none";
}

async function doUpload() {
  if (!selectedFile) return;

  const btn = $("#btnSubmit");
  btn.disabled = true;
  btn.textContent = "上传中...";
  $("#uploadProgress").style.display = "";
  $("#progressFill").style.width = "0%";
  $("#progressText").textContent = "正在上传...";

  const formData = new FormData();
  formData.append("video", selectedFile);
  formData.append("title", $("#uploadTitle").value.trim() || selectedFile.name);
  formData.append("desc", $("#uploadDesc").value.trim());

  try {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload");

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        const pct = Math.round((e.loaded / e.total) * 100);
        $("#progressFill").style.width = pct + "%";
        $("#progressText").textContent = `上传中 ${pct}% (${formatSize(e.loaded)} / ${formatSize(e.total)})`;
      }
    };

    const result = await new Promise((resolve, reject) => {
      xhr.onload = () => {
        try { resolve(JSON.parse(xhr.responseText)); } catch { reject(new Error("解析失败")); }
      };
      xhr.onerror = () => reject(new Error("网络错误"));
      xhr.send(formData);
    });

    if (!result.ok) throw new Error(result.error || "上传失败");

    selectedFile = null;
    fileInput.value = "";
    $("#uploadForm").style.display = "none";
    $("#uploadProgress").style.display = "none";

    switchTab("all");
    loadVideos();

    // 自动播放刚上传的视频
    setTimeout(() => playVideo(result.video.filename), 500);
  } catch (e) {
    alert("上传失败: " + e.message);
    btn.disabled = false;
    btn.textContent = "上传视频";
  }
}

// ===== 分享 =====
async function loadShareInfo() {
  try {
    const res = await fetch("/api/share");
    const data = await res.json();
    if (data.qr) $("#qrImage").src = data.qr;

    $("#urlList").innerHTML = data.urls
      .map(
        (url) => `
      <div class="url-item">
        <code>${escapeHtml(url)}</code>
        <button class="btn-copy" onclick="copyUrl('${escapeHtml(url)}')">复制</button>
      </div>`
      )
      .join("");

    if (data.ips.length === 0) {
      $("#urlList").innerHTML =
        '<div class="url-item"><code style="color:#f39c12;">未检测到局域网 IP，确保已连接 WiFi</code></div>';
    }
  } catch (e) {
    console.error(e);
  }
}

async function copyUrl(url) {
  try {
    await navigator.clipboard.writeText(url);
    const btns = $$(".btn-copy");
    btns.forEach((b) => {
      if (b.textContent === "复制") b.textContent = "已复制!";
    });
    setTimeout(() => btns.forEach((b) => { if (b.textContent === "已复制!") b.textContent = "复制"; }), 1500);
  } catch {
    // fallback
    const ta = document.createElement("textarea");
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    document.body.removeChild(ta);
    alert("已复制: " + url);
  }
}

// ===== 初始化 =====
document.addEventListener("DOMContentLoaded", () => {
  loadVideos();

  // 检查 URL hash，如果有 video 参数则自动播放
  const hash = location.hash;
  if (hash.startsWith("#video=")) {
    const videoId = decodeURIComponent(hash.slice(7));
    // 等列表加载完再播放
    setTimeout(() => {
      const v = videos.find((vid) => vid.id === videoId);
      if (v) playVideo(videoId);
    }, 800);
  }

  // 更新当前播放视频的 URL hash，方便分享
  mainVideo.addEventListener("play", () => {
    if (currentVideo) {
      history.replaceState(null, "", "#video=" + encodeURIComponent(currentVideo.id));
    }
  });
});
