import { CONFIG } from '../initializers/constants'
import { BrokenHosts } from './broken-hosts/broken-hosts'

// Hosts excluded from search results and from the images proxy: blacklisted by the admin or currently broken
export function getExcludedHosts () {
  const hosts = new Set(BrokenHosts.Instance.getHosts())

  if (CONFIG.API.BLACKLIST.ENABLED && Array.isArray(CONFIG.API.BLACKLIST.HOSTS)) {
    for (const host of CONFIG.API.BLACKLIST.HOSTS) hosts.add(host)
  }

  return hosts
}

export function isExcludedHost (host: string) {
  if (BrokenHosts.Instance.has(host)) return true

  return CONFIG.API.BLACKLIST.ENABLED &&
    Array.isArray(CONFIG.API.BLACKLIST.HOSTS) &&
    CONFIG.API.BLACKLIST.HOSTS.includes(host)
}
