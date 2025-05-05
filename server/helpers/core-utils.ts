export function isDevInstance () {
  return process.env.NODE_ENV === 'dev'
}

export function waitMs (ms: number) {
  return new Promise<void>(res => {
    setTimeout(() => res(), ms)
  })
}
