import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(__dirname, '..');

/**
 * Picks the active Wi-Fi / Ethernet LAN IPv4 address while ignoring virtual
 * adapters such as VirtualBox (192.168.56.x), VMware, Hyper-V, or WSL.
 */
function detectBestLanIp() {
  const ifaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(ifaces)) {
    if (!addrs) continue;
    const lowerName = name.toLowerCase();
    const isVirtual =
      lowerName.includes('virtual') ||
      lowerName.includes('vbox') ||
      lowerName.includes('vmware') ||
      lowerName.includes('wsl') ||
      lowerName.includes('hyper-v') ||
      lowerName.includes('docker') ||
      lowerName.includes('loopback');

    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('192.168.56.') || addr.address.startsWith('169.254.')) continue;

      let priority = 3;
      if (lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('wlan')) {
        priority = 1;
      } else if (!isVirtual) {
        priority = 2;
      } else {
        priority = 9;
      }
      candidates.push({ name, address: addr.address, priority });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return candidates[0]?.address || '';
}

const extraArgs = process.argv.slice(2);
const env = { ...process.env };

if (!env.REACT_NATIVE_PACKAGER_HOSTNAME && !extraArgs.includes('--tunnel')) {
  const lanIp = detectBestLanIp();
  if (lanIp) {
    env.REACT_NATIVE_PACKAGER_HOSTNAME = lanIp;
    console.log(`[CriSco Expo] Using Wi-Fi LAN IP: ${lanIp}`);
  }
}

const expoCliPath = path.join(mobileRoot, 'node_modules', 'expo', 'bin', 'cli');
const child = spawn(process.execPath, [expoCliPath, 'start', ...extraArgs], {
  cwd: mobileRoot,
  stdio: 'inherit',
  env,
});

child.on('exit', (code) => process.exit(code ?? 0));
