// Starts the Vite server for the inspection page and a headless Chrome; one page per state.
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const here = fileURLToPath(new URL('.', import.meta.url));
const CHROMES = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean);

export const chromePath = () => CHROMES.find((p) => existsSync(p));

export async function start() {
  const chrome = chromePath();
  if (!chrome) throw new Error('No Chrome found: set CHROME_PATH');
  const server = await createServer({ configFile: here + 'vite.config.ts', server: { port: 0, host: '127.0.0.1' } });
  await server.listen();
  const addr = server.httpServer.address();
  const base = `http://127.0.0.1:${addr.port}/index.html`;
  const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox', '--force-renderer-accessibility', '--disable-gpu'] });
  return {
    base,
    browser,
    async close() {
      await browser.close();
      await server.close();
    },
  };
}
