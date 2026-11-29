import { createApp, DEFAULT_DB_PATH } from './app.js';

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const dbPath = process.env.DB_PATH || DEFAULT_DB_PATH;

const app = createApp({ dbPath });

app.server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`[server] 端口 ${port} 已被占用，请设置 PORT 环境变量，例如：PORT=3001 node server/index.js`);
  } else {
    console.error('[server] 启动失败:', error);
  }
  process.exit(1);
});

app.server.listen(port, host, () => {
  console.log('');
  console.log('  茶韵山林 · 古树茶商城服务已启动');
  console.log(`  运营后台   http://127.0.0.1:${port}/admin/`);
  console.log(`  API 健康   http://127.0.0.1:${port}/api/health`);
  console.log(`  数据文件   ${dbPath}`);
  console.log('  小程序请求 http://127.0.0.1:' + port + '（开发者工具需关闭合法域名校验）');
  console.log('');
  if (host === '0.0.0.0') {
    console.log('  已监听 0.0.0.0：真机调试请使用本机局域网 IP，并保持同一 Wi-Fi。');
    console.log('');
  }
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] 收到 ${signal}，正在关闭…`);
  await app.close();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
