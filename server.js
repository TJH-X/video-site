const express = require("express");
const multer = require("multer");
const QRCode = require("qrcode");
const path = require("path");
const fs = require("fs");
const os = require("os");

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_URL = process.env.PUBLIC_URL || ""; // 部署后的公网地址

// 视频存放目录
const VIDEOS_DIR = path.join(__dirname, "videos");
if (!fs.existsSync(VIDEOS_DIR)) {
  fs.mkdirSync(VIDEOS_DIR, { recursive: true });
}

// 视频元数据文件
const META_FILE = path.join(VIDEOS_DIR, ".meta.json");
function loadMeta() {
  try {
    return JSON.parse(fs.readFileSync(META_FILE, "utf-8"));
  } catch {
    return [];
  }
}
function saveMeta(meta) {
  fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2));
}

// Multer 配置 — 上传视频
const storage = multer.diskStorage({
  destination: VIDEOS_DIR,
  filename(req, file, cb) {
    const ext = path.extname(file.originalname) || ".mp4";
    const name = Date.now() + "-" + Math.random().toString(36).slice(2, 8) + ext;
    cb(null, name);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 2 * 1024 * 1024 * 1024 }, // 2GB
  fileFilter(req, file, cb) {
    const allowed = [".mp4", ".webm", ".ogg", ".mov", ".avi", ".mkv"];
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, allowed.includes(ext));
  },
});

// 获取本机局域网 IP
function getLocalIPs() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === "IPv4" && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

// 静态文件
app.use(express.static(__dirname));
app.use(express.json());

// API: 获取视频列表
app.get("/api/videos", (req, res) => {
  let meta = loadMeta();
  meta = meta.filter((m) => fs.existsSync(path.join(VIDEOS_DIR, m.filename)));
  saveMeta(meta);

  const userVideos = meta.map((m) => ({
    id: m.filename,
    title: m.title,
    desc: m.desc || "",
    duration: m.duration || "",
    size: m.size || 0,
    date: m.date || "",
    views: m.views || 0,
    url: "/api/video/" + encodeURIComponent(m.filename),
    poster: m.poster || "",
  }));

  const demos = DEMO_VIDEOS.map((d) => ({
    id: d.filename,
    title: d.title,
    desc: d.desc,
    duration: d.duration,
    size: 0,
    date: d.date,
    views: d.views,
    url: d.url,
    poster: d.poster,
    color: d.color,
  }));

  res.json([...userVideos, ...demos]);
});

// API: 流式播放视频 (支持 Range 请求，允许拖动进度条)
app.get("/api/video/:filename", (req, res) => {
  const filepath = path.join(VIDEOS_DIR, req.params.filename);
  if (!fs.existsSync(filepath)) return res.status(404).end();

  const stat = fs.statSync(filepath);
  const fileSize = stat.size;
  const range = req.headers.range;

  // 增加播放计数
  const meta = loadMeta();
  const item = meta.find((m) => m.filename === req.params.filename);
  if (item) {
    item.views = (item.views || 0) + 1;
    saveMeta(meta);
  }

  if (range) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunkSize = end - start + 1;

    res.writeHead(206, {
      "Content-Range": `bytes ${start}-${end}/${fileSize}`,
      "Accept-Ranges": "bytes",
      "Content-Length": chunkSize,
      "Content-Type": "video/mp4",
    });
    fs.createReadStream(filepath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      "Content-Length": fileSize,
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
    });
    fs.createReadStream(filepath).pipe(res);
  }
});

// API: 视频缩略图
app.get("/api/thumb/:filename", (req, res) => {
  let item = loadMeta().find((m) => m.filename === req.params.filename);
  if (!item) item = DEMO_VIDEOS.find((d) => d.filename === req.params.filename);
  const color = item?.color || "#444";
  const title = item?.title || "Video";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="225">
    <rect width="400" height="225" fill="${color}"/>
    <polygon points="170,85 170,140 215,112" fill="rgba(255,255,255,0.8)"/>
    <text x="200" y="185" text-anchor="middle" fill="rgba(255,255,255,0.5)" font-size="14" font-family="sans-serif">${title.slice(0, 20)}</text>
  </svg>`;
  res.set("Content-Type", "image/svg+xml");
  res.send(svg);
});

// API: 上传视频
app.post("/api/upload", upload.single("video"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "请选择视频文件" });

  const meta = loadMeta();
  const title = req.body.title || req.file.originalname.replace(/\.[^.]+$/, "");
  const colors = ["#e67e22", "#3498db", "#9b59b6", "#e74c3c", "#2ecc71", "#1abc9c", "#f39c12", "#2980b9"];
  const entry = {
    filename: req.file.filename,
    title,
    desc: req.body.desc || "",
    size: req.file.size,
    date: new Date().toISOString().slice(0, 10),
    views: 0,
    duration: "",
    color: colors[Math.floor(Math.random() * colors.length)],
    poster: "/api/thumb/" + req.file.filename,
  };
  meta.unshift(entry);
  saveMeta(meta);

  res.json({ ok: true, video: { ...entry, url: "/api/video/" + encodeURIComponent(entry.filename) } });
});

// API: 删除视频 (演示视频不可删除)
app.delete("/api/video/:filename", (req, res) => {
  if (req.params.filename.startsWith("_demo_")) {
    return res.status(400).json({ error: "演示视频不可删除" });
  }
  const filepath = path.join(VIDEOS_DIR, req.params.filename);
  if (fs.existsSync(filepath)) fs.unlinkSync(filepath);

  let meta = loadMeta();
  meta = meta.filter((m) => m.filename !== req.params.filename);
  saveMeta(meta);

  res.json({ ok: true });
});

// API: 获取分享信息
app.get("/api/share", async (req, res) => {
  let urls = [];
  if (PUBLIC_URL) {
    urls = [PUBLIC_URL];
  } else {
    const ips = getLocalIPs();
    urls = ips.map((ip) => `http://${ip}:${PORT}`);
  }
  let qrData = null;
  if (urls.length > 0) {
    try { qrData = await QRCode.toDataURL(urls[0]); } catch {}
  }
  res.json({ urls, qr: qrData });
});

// 预置演示视频 (在线示例视频，无需占用存储)
const DEMO_VIDEOS = [
  {
    filename: "_demo_bunny",
    title: "Big Buck Bunny",
    desc: "开源动画短片，Blender 基金会制作。",
    url: "http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4",
    poster: "https://picsum.photos/seed/bunny/400/225",
    duration: "9:56", views: 1250000, date: "2024-03-15", color: "#e67e22",
  },
  {
    filename: "_demo_sintel",
    title: "Sintel",
    desc: "Blender 基金会第三部开源电影，奇幻冒险故事。",
    url: "http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4",
    poster: "https://picsum.photos/seed/sintel/400/225",
    duration: "14:48", views: 890000, date: "2024-01-22", color: "#3498db",
  },
  {
    filename: "_demo_tears",
    title: "Tears of Steel",
    desc: "科幻短片，真人表演与 CGI 结合，Blender 基金会出品。",
    url: "http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4",
    poster: "https://picsum.photos/seed/tears/400/225",
    duration: "12:14", views: 670000, date: "2024-05-08", color: "#9b59b6",
  },
  {
    filename: "_demo_subaru",
    title: "Subaru Outback",
    desc: "斯巴鲁 Outback 道路行驶演示。",
    url: "http://commondatastorage.googleapis.com/gtv-videos-bucket/sample/SubaruOutbackOnStreetAndDirt.mp4",
    poster: "https://picsum.photos/seed/subaru/400/225",
    duration: "2:52", views: 780000, date: "2024-02-14", color: "#1abc9c",
  },
];

app.listen(PORT, "0.0.0.0", () => {
  const ips = getLocalIPs();
  console.log("\n  🎬 VideoSite 已启动!\n");
  console.log("  本地访问: http://localhost:" + PORT);
  ips.forEach((ip) => console.log("  局域网:   http://" + ip + ":" + PORT));
  console.log("\n  分享局域网地址给其他人即可一起使用\n");
});
