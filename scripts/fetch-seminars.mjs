#!/usr/bin/env node
/**
 * 灵记 · 交大计算机系讲座自动抓取
 * 抓取 https://cs.sjtu.edu.cn/xshd.html（学术活动）-> 写成 data/seminars.json，
 * 前端 seminars.html 直接读取渲染。
 *
 * 注意：cs.sjtu.edu.cn 仅对国内网络稳定可达；GitHub Actions 的海外 runner
 * 可能直连超时。因此本脚本做了重试与优雅降级：抓取失败时保留上次数据并
 * 以 0 退出（不把 workflow 标红、不发失败邮件），由本机定时任务兜底更新。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'data');
const OUT_FILE = path.join(DATA_DIR, 'seminars.json');
const BASE = 'https://cs.sjtu.edu.cn';
const LIST = BASE + '/xshd.html';
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 LingjiBot/1.0';
const log = (...a) => console.log('[seminars]', ...a);
const warn = (...a) => console.log('::warning::[seminars]', ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function readOld() {
  try { return JSON.parse(fs.readFileSync(OUT_FILE, 'utf8')); }
  catch { return null; }
}

function summary(text) {
  if (process.env.GITHUB_STEP_SUMMARY) {
    try { fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n'); } catch {}
  }
}

function normDate(s) {
  const m = String(s || '').match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (!m) return null;
  const [, y, mo, d] = m;
  return `${y}-${String(+mo).padStart(2, '0')}-${String(+d).padStart(2, '0')}`;
}

async function get(url, attempts = 3) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml' },
        redirect: 'follow',
        signal: AbortSignal.timeout(15000)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.text();
    } catch (e) {
      lastErr = e;
      log(`第 ${i}/${attempts} 次请求失败：${e.name || ''} ${e.cause?.code || e.message || ''}`);
      if (i < attempts) await sleep(1200 * i);
    }
  }
  throw lastErr;
}

function parseBlock(txt) {
  let title = txt, time = '', location = '', speaker = '';
  if (txt.includes('时间：')) {
    const [t, rest] = txt.split('时间：');
    title = t.trim();
    if (rest.includes('地点：')) {
      const [tt, rest2] = rest.split('地点：');
      time = tt.trim();
      if (rest2.includes('报告人：')) {
        const [loc, sp] = rest2.split('报告人：');
        location = loc.trim();
        speaker = sp.trim();
      } else location = rest2.trim();
    } else time = rest.trim();
  }
  return { title, time, location, speaker };
}

function parseSeminars(html) {
  const items = [];
  const seen = new Set();
  const aRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/g;
  let m;
  while ((m = aRe.exec(html))) {
    const attrs = m[1];
    const inner = m[2];
    const hrefM = attrs.match(/href="([^"]*)"/i);
    if (!hrefM) continue;
    const href = hrefM[1];
    // 只收真正的讲座详情页（/xshd/<数字id>.html，id 至少 3 位）；
    // 排除分页链接（/xshd/p1.html、上页/下页/纯数字标题）
    const idM = href.match(/\/xshd\/(\d{3,})\.html/i);
    if (!idM) continue;
    const txt = inner.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!txt) continue;
    if (/^[0-9]+$/.test(txt) || txt === '上页' || txt === '下页') continue;
    const link = href.startsWith('http') ? href : BASE + '/' + href.replace(/^\//, '');
    if (seen.has(link)) continue;
    seen.add(link);
    const imgM = inner.match(/<img\b[^>]*src="([^"]*)"/i);
    const poster = imgM ? (imgM[1].startsWith('http') ? imgM[1] : BASE + imgM[1]) : '';
    const { title, time, location, speaker } = parseBlock(txt);
    const date = normDate(time || txt);
    items.push({ title, date, time, location, speaker, poster, link });
  }
  return items.sort((a, b) => (b.date || '0000-00-00').localeCompare(a.date || '0000-00-00'));
}

async function main() {
  const html = await get(LIST);
  const items = parseSeminars(html);
  if (!items.length) throw new Error('页面解析出 0 条讲座，疑似站点结构变化');

  const old = readOld();
  const changed = !old || JSON.stringify(old.seminars) !== JSON.stringify(items);
  if (!changed) {
    log(`数据无变化（${items.length} 条），跳过写入`);
    summary(`讲座抓取成功：${items.length} 条，数据无变化。`);
    return;
  }

  const out = {
    generatedAt: Date.now(),
    generatedAtISO: new Date().toISOString(),
    source: LIST,
    count: items.length,
    seminars: items
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2));
  log(`完成：${items.length} 条 -> data/seminars.json`);
  summary(`讲座抓取成功：${items.length} 条，已更新 data/seminars.json。`);
}

main().catch(e => {
  const old = readOld();
  const reason = `${e.name || 'Error'}: ${e.cause?.code || e.message || e}`;
  if (old && old.seminars?.length) {
    warn(`无法访问 cs.sjtu.edu.cn（${reason}），保留上次数据 ${old.seminars.length} 条；本机定时任务会兜底更新。`);
    summary(`海外服务器无法连通交大站点（${reason}），已保留上次数据 ${old.seminars.length} 条，本次不判定为失败。`);
    process.exit(0);
  }
  console.error('[seminars] 抓取失败且无历史数据：', reason);
  process.exit(1);
});
