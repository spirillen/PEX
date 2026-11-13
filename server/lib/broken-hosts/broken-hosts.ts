export interface BrokenHost {
  host: string

  // Why the last health check failed
  reason: string

  brokenSince: number
  lastCheckedAt: number
  nextCheckAt: number

  failedChecks: number
}

// Hosts excluded from search results after a report and a failed API health check, until they work again
export class BrokenHosts {
  private static instance: BrokenHosts

  private readonly entries = new Map<string, BrokenHost>()

  has (host: string) {
    return this.entries.has(host)
  }

  getHosts () {
    return Array.from(this.entries.keys())
  }

  list () {
    return Array.from(this.entries.values())
  }

  save (entry: BrokenHost) {
    this.entries.set(entry.host, entry)
  }

  remove (host: string) {
    this.entries.delete(host)
  }

  static get Instance () {
    return this.instance || (this.instance = new this())
  }
}
