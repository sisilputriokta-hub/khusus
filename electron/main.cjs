const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const http = require('node:http');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let serverStarted = false;
let activePort = Number(process.env.PORT) || 3000;

function findAvailablePort(preferredPort = 3000) {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => {
      const fallback = net.createServer();
      fallback.listen(0, '127.0.0.1', () => {
        const addr = fallback.address();
        const freePort = typeof addr === 'object' && addr ? addr.port : 3456;
        fallback.close(() => resolve(freePort));
      });
    });
    tester.listen(preferredPort, '127.0.0.1', () => {
      tester.close(() => resolve(preferredPort));
    });
  });
}

function waitForServer(url, retries = 40) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const check = () => {
      attempts += 1;
      const req = http.get(`${url}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else if (attempts < retries) {
          setTimeout(check, 200);
        } else {
          reject(new Error('Server health check failed'));
        }
      });
      req.on('error', () => {
        if (attempts < retries) {
          setTimeout(check, 200);
        } else {
          reject(new Error('Server failed to start in time'));
        }
      });
    };
    check();
  });
}

function ensureBuiltInSourceMode(appRoot, serverPath, distDir) {
  const serverExists = fs.existsSync(serverPath);
  const distExists = fs.existsSync(path.join(distDir, 'index.html'));
  if (serverExists && distExists) return;

  const sourceServerTs = path.join(appRoot, 'server.ts');
  if (!fs.existsSync(sourceServerTs)) {
    throw new Error(
      `File server.js tidak ditemukan di: ${serverPath}\nJalankan JALANKAN-LANGSUNG.bat terlebih dahulu.`
    );
  }

  const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const buildEnv = { ...process.env, NODE_ENV: 'development' };

  const hasModules =
    fs.existsSync(path.join(appRoot, 'node_modules', 'vite-plugin-pwa')) &&
    fs.existsSync(path.join(appRoot, 'node_modules', 'esbuild'));

  if (!hasModules) {
    const inst = spawnSync(npmCmd, ['install', '--legacy-peer-deps'], {
      cwd: appRoot,
      shell: true,
      encoding: 'utf8',
      env: buildEnv,
    });
    if (inst.status !== 0) {
      throw new Error(
        `Gagal menginstal dependensi proyek:\n${inst.stderr || inst.stdout || 'Unknown error'}`
      );
    }
  }

  const build = spawnSync(npmCmd, ['run', 'build'], {
    cwd: appRoot,
    shell: true,
    encoding: 'utf8',
    env: buildEnv,
  });

  if (build.status !== 0 || !fs.existsSync(serverPath)) {
    throw new Error(
      `Gagal membangun server.js secara otomatis:\n${build.stderr || build.stdout || 'Unknown error'}`
    );
  }
}

async function startBackendServer() {
  if (serverStarted) return;

  activePort = await findAvailablePort(Number(process.env.PORT) || 3000);

  const appRoot = path.resolve(__dirname, '..');
  const serverPath = path.join(appRoot, 'server.js');
  const distDir = path.join(appRoot, 'dist');
  const dataDir = path.join(app.getPath('userData'), 'adpulse-data');

  ensureBuiltInSourceMode(appRoot, serverPath, distDir);

  process.env.NODE_ENV = 'production';
  process.env.PORT = String(activePort);
  process.env.HOST = '127.0.0.1';
  process.env.IS_ELECTRON_EMBEDDED = '1';
  process.env.ADPULSE_DATA_DIR = dataDir;
  process.env.APP_DIST_DIR = distDir;

  // Jalankan Express server langsung di dalam proses Electron tanpa spawn/fork .exe baru
  await import(pathToFileURL(serverPath).href);
  serverStarted = true;
}

function createWindow(appUrl) {
  const appRoot = path.resolve(__dirname, '..');
  const iconCandidates = [
    path.join(appRoot, 'dist', 'favicon.ico'),
    path.join(appRoot, 'public', 'favicon.ico'),
    path.join(
      appRoot,
      'dist',
      'assets',
      'aistudio',
      '2b4f1be8-af75-490c-ab4f-cbc6b275d2a1_287478e8.jfif'
    ),
  ];
  const iconPath = iconCandidates.find((p) => fs.existsSync(p)) || iconCandidates[0];

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: 'META ADS MONITOR PRO — BOAI Enterprise',
    icon: iconPath,
    backgroundColor: '#0A1628',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL(appUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  try {
    await startBackendServer();
    const appUrl = `http://127.0.0.1:${activePort}`;
    await waitForServer(appUrl);
    createWindow(appUrl);
  } catch (err) {
    dialog.showErrorBox(
      'Gagal Memulai META ADS MONITOR PRO',
      err instanceof Error ? err.message : String(err)
    );
    app.quit();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow(`http://127.0.0.1:${activePort}`);
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
