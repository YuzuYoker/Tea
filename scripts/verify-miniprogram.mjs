#!/usr/bin/env node
/**
 * Static checks for the native WeChat mini program.
 * Run: npm run verify:mp
 *
 * This does not replace WeChat DevTools; it catches missing page files,
 * broken JSON, missing components/images, bad tabBar icons, missing event
 * handlers and unbalanced WXML tags before the project is imported.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MP = path.join(ROOT, 'miniprogram');
const errors = [];
const warnings = [];
const stats = { pages: 0, components: 0, events: 0, images: 0, json: 0 };

function fail(message) {
  errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    fail(`JSON 解析失败: ${rel(file)} — ${error.message}`);
    return null;
  }
}

function rel(file) {
  return path.relative(ROOT, file).replace(/\\/g, '/');
}

function exists(file) {
  return fs.existsSync(file) && fs.statSync(file).isFile();
}

function checkPng(file) {
  if (!exists(file)) {
    fail(`图片不存在: ${rel(file)}`);
    return;
  }
  const stat = fs.statSync(file);
  if (stat.size > 40 * 1024) fail(`tabBar 图标超过 40KB: ${rel(file)} (${(stat.size / 1024).toFixed(1)}KB)`);
  stats.images += 1;
  const buffer = fs.readFileSync(file);
  if (buffer.length < 24 || buffer.toString('ascii', 1, 4) !== 'PNG') {
    fail(`tabBar 图标不是 PNG: ${rel(file)}`);
    return;
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width !== 81 || height !== 81) {
    warn(`tabBar 图标建议 81x81: ${rel(file)} 实际 ${width}x${height}`);
  }
}

function resolveComponent(fromDir, value) {
  const base = value.startsWith('/') ? path.join(MP, value.slice(1)) : path.resolve(fromDir, value);
  return base;
}

function checkUsingComponents(jsonFile, dir) {
  const json = readJson(jsonFile);
  if (!json || !json.usingComponents) return;
  for (const [name, value] of Object.entries(json.usingComponents)) {
    const base = resolveComponent(dir, value);
    for (const ext of ['.json', '.js', '.wxml']) {
      if (!exists(base + ext)) fail(`${rel(jsonFile)} 引用的组件「${name}」缺少 ${rel(base + ext)}`);
    }
  }
}

function collectJsText(file) {
  return exists(file) ? fs.readFileSync(file, 'utf8') : '';
}

function checkEvents(wxmlFile, jsFile) {
  if (!exists(wxmlFile)) return;
  const wxml = fs.readFileSync(wxmlFile, 'utf8');
  const js = collectJsText(jsFile);
  const re = /(?:bind|catch)(?::)?[a-zA-Z]+="([A-Za-z_$][\w$]*)"/g;
  let match;
  while ((match = re.exec(wxml)) !== null) {
    const handler = match[1];
    stats.events += 1;
    const defined = new RegExp(`(?:^|[^\\w$.])${handler}\\s*\\(`, 'm').test(js)
      || new RegExp(`${handler}\\s*:`).test(js);
    if (!defined) fail(`${rel(wxmlFile)} 绑定的事件处理函数「${handler}」未在 ${rel(jsFile)} 中找到`);
  }
  const imageRe = /src="(\/images\/[^"{}]+)"/g;
  while ((match = imageRe.exec(wxml)) !== null) {
    const file = path.join(MP, match[1].replace(/^\//, ''));
    if (!exists(file)) fail(`${rel(wxmlFile)} 引用的本地图片不存在: ${match[1]}`);
    else stats.images += 1;
  }
}

function checkWxmlBalance(wxmlFile) {
  if (!exists(wxmlFile)) return;
  let source = fs.readFileSync(wxmlFile, 'utf8');
  source = source.replace(/<!--[\s\S]*?-->/g, '');
  source = source.replace(/\{\{[\s\S]*?\}\}/g, 'EXPR');
  const stack = [];
  const tagRe = /<\s*(\/?)\s*([a-zA-Z][\w-]*)([^>]*)>/g;
  let match;
  while ((match = tagRe.exec(source)) !== null) {
    const closing = match[1] === '/';
    const name = match[2];
    const rest = match[3] || '';
    const selfClosing = /\/\s*$/.test(rest);
    if (selfClosing) continue;
    if (closing) {
      const top = stack.pop();
      if (top !== name) {
        fail(`${rel(wxmlFile)} 标签不匹配: 期望 </${top || '?'}>，实际 </${name}>`);
        return;
      }
    } else {
      stack.push(name);
    }
  }
  if (stack.length) fail(`${rel(wxmlFile)} 存在未闭合标签: ${stack.join(', ')}`);
}

function main() {
  const projectConfig = readJson(path.join(ROOT, 'project.config.json'));
  if (!projectConfig) return;
  if (projectConfig.miniprogramRoot !== 'miniprogram/') fail('project.config.json 的 miniprogramRoot 应为 miniprogram/');
  if (projectConfig.setting?.urlCheck !== false) fail('project.config.json 需设置 setting.urlCheck=false 以便本地调试');
  if (projectConfig.compileType !== 'miniprogram') fail('project.config.json 的 compileType 应为 miniprogram');

  const appJson = readJson(path.join(MP, 'app.json'));
  if (!appJson) return;
  stats.json += 1;
  const pages = appJson.pages || [];
  if (!pages.length) fail('app.json 未注册页面');

  for (const page of pages) {
    stats.pages += 1;
    const base = path.join(MP, page);
    for (const ext of ['.js', '.json', '.wxml', '.wxss']) {
      if (!exists(base + ext)) fail(`页面缺少文件: ${page}${ext}`);
    }
    const jsonFile = base + '.json';
    if (exists(jsonFile)) {
      readJson(jsonFile);
      stats.json += 1;
      checkUsingComponents(jsonFile, path.dirname(base));
    }
    checkEvents(base + '.wxml', base + '.js');
    checkWxmlBalance(base + '.wxml');
  }

  const tabBar = appJson.tabBar;
  if (!tabBar || !Array.isArray(tabBar.list)) {
    fail('app.json 缺少 tabBar');
  } else {
    if (tabBar.list.length < 2 || tabBar.list.length > 5) fail('tabBar 数量必须为 2–5 项');
    if (!tabBar.color || !tabBar.selectedColor || !tabBar.backgroundColor) fail('tabBar 缺少颜色配置');
    for (const item of tabBar.list) {
      if (!pages.includes(item.pagePath)) fail(`tabBar 页面未在 pages 注册: ${item.pagePath}`);
      if (!item.iconPath || !item.selectedIconPath) fail(`tabBar「${item.text}」缺少图标`);
      if (item.iconPath) checkPng(path.join(MP, item.iconPath));
      if (item.selectedIconPath) checkPng(path.join(MP, item.selectedIconPath));
    }
  }

  const componentsDir = path.join(MP, 'components');
  if (fs.existsSync(componentsDir)) {
    for (const name of fs.readdirSync(componentsDir)) {
      const dir = path.join(componentsDir, name);
      if (!fs.statSync(dir).isDirectory()) continue;
      stats.components += 1;
      const base = path.join(dir, name);
      for (const ext of ['.js', '.json', '.wxml']) {
        if (!exists(base + ext)) fail(`组件缺少文件: components/${name}/${name}${ext}`);
      }
      const json = readJson(base + '.json');
      if (json && json.component !== true) fail(`组件 ${name} 的 JSON 需设置 "component": true`);
      checkEvents(base + '.wxml', base + '.js');
      checkWxmlBalance(base + '.wxml');
    }
  }

  const appJs = collectJsText(path.join(MP, 'app.js'));
  if (!appJs.includes('App(')) fail('app.js 未调用 App()');
  if (!appJs.includes('ensureSession')) warn('app.js 未在启动时初始化访客会话');

  console.log('');
  console.log(`小程序静态校验：${stats.pages} 个页面 · ${stats.components} 个组件 · ${stats.events} 个事件绑定 · ${stats.json} 个 JSON · ${stats.images} 个图片引用`);
  if (warnings.length) {
    console.log(`\n警告 ${warnings.length} 条：`);
    warnings.forEach((item) => console.log(`  ⚠ ${item}`));
  }
  if (errors.length) {
    console.log(`\n失败 ${errors.length} 条：`);
    errors.forEach((item) => console.log(`  ✗ ${item}`));
    process.exit(1);
  }
  console.log('✓ 小程序工程静态校验通过（默认 touristappid 游客模式，本地需关闭合法域名校验）');
}

main();
